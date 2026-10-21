# Sundus Stock — Team Access

Graduated from the approved Sundus login, invitation, and online-team mockups, without modifying them. This app provides invitation-only custom four-digit PIN authentication, account settings, and scoped access management. After sign-in, the approved online-team workspace opens on Order cart as an explicitly labeled **frontend demo**. Its fictional orders, stock, customers, and role exploration are local memory only: no live inventory or reservation APIs are connected, and no existing inventory tables are modified.

The demo is independently copied into `src/workspace`, lazy-loaded behind real authentication, and isolated with `.sundus-demo` CSS. Use **My account** for real account/PIN/team access management; the demo role selector never changes real identity or permissions. Language is shared across both views. Demo state survives switching to My account and back, but is discarded on logout, account change, or reload. The demo's own review controls are simulations only.

## Development setup

`DATABASE_URL` and a random `SESSION_SECRET` of at least 32 characters must exist in Replit Secrets. The latter peppers PIN hashes; changing it requires PIN reset links for existing accounts. Never put either secret in source control.

The additive development migration is `lib/db/migrations/001_sundus_auth_dev.sql`. Apply it explicitly to the development database using the database SQL tool. It has already been applied in this workspace. Do **not** run Drizzle push/push-force: the existing inventory schema is intentionally untouched. There is no startup or deployment DDL. For Replit-managed production, Publish applies the development schema diff; review that diff and do not select data overwrite.

Before/after migration counts: stores **4**, items **15**, app_users **7**. The original accounts are not automatically enrolled; users need an invitation into the separate `sundus_auth_*` tables.

### First owner

The workspace administrator runs this privately in the workspace Shell, replacing the example values:

```sh
pnpm --filter @workspace/scripts sundus:owner --name 'Your Name' --email 'you@example.com' --origin 'https://your-preview-host'
```

Use `--phone 'your-phone-number'` instead of `--email` if preferred. Phone identifiers accept spaces, parentheses, and hyphens and normalize those away; use the same country-code format when signing in. Email identifiers are case-insensitive.

The command prints one private 48-hour invitation URL **directly to your Shell**. Do not paste it into agent chat, logs, or public channels. Open it, choose and confirm a four-digit PIN, then sign in. Re-running before acceptance revokes previous bootstrap links. Once any owner exists, bootstrap refuses; an existing owner must invite additional owners. There is no public setup endpoint and no first-visitor administrator. This CLI refuses deployment/production runtime and requires a workspace.

Production provisioning should be planned before publishing: managed Publish does not copy development account data by default. The workspace-only bootstrap intentionally does not provision production. An authorized operator must use an approved production-data provisioning process for a first-owner invitation; do not weaken the CLI guard or add an HTTP bootstrap endpoint.

### Roles and access

- Owner: invite all roles, reset any account, change other users' roles and active status. Cannot change their own role or deactivate themselves.
- Store manager: invite/reset only store staff assigned to their own existing store.
- Online lead: invite/reset only online agents assigned to their exact team name.
- Store staff and online agents: account details, own PIN change and logout only.

Store names and IDs are read from the existing four-store table. No inventory data is changed. Only owners establish store/team assignments. Team names are exact, case-sensitive identifiers.

Invitations and resets are delivered manually. The authenticated UI shows a URL only at issuance; copy it then. No email or SMS is sent. Links use URL fragments, are consumed by POST, stored hashed, single-use, and valid for 48 hours. Reissue revokes earlier links for that identifier. Reset issuance and acceptance revoke account sessions. Deactivation and role changes revoke sessions and outstanding links created by or for that user.

## Security and operations

PINs use random salts + scrypt over HMAC-SHA256 with the secret pepper. Four-digit PINs remain low entropy: persistent account and IP limits are essential. Accounts get five attempts before a temporary lock; IPs get thirty requests before a lock. Progressive locks start at 30 seconds, grow to one hour, and counters age after 24 hours. Successful login clears the account counter, not the IP counter. IPs and identifiers are hashed in the attempt table.

Sessions use random 256-bit tokens, hashed in PostgreSQL, with an eight-hour absolute expiry. Cookies are HttpOnly, SameSite=Lax, root-path, and Secure under proxied HTTPS or production. Login rotates the presented session. Current-PIN changes revoke all other sessions.

The server trusts exactly one reverse-proxy hop. Deployment must preserve the original Host and X-Forwarded-Proto and replace untrusted X-Forwarded-For headers at that trusted boundary. All mutating auth routes require an exact same-origin Origin and `X-Sundus-Request: 1`; there is no credentialed wildcard CORS. Auth responses are no-store. Never add request-body or cookie logging. Expired rows can be removed later by a separately authorized maintenance operation; no global cleanup runs on startup.

## Contract, checks, and tests

```sh
pnpm --filter @workspace/api-spec run codegen
pnpm run typecheck:libs
pnpm --filter @workspace/api-server run typecheck
pnpm --filter @workspace/sundus-login run typecheck
pnpm --filter @workspace/scripts run typecheck
pnpm --filter @workspace/api-server run test:auth
pnpm --filter @workspace/sundus-login run test
pnpm --filter @workspace/api-server run build
PORT=5173 BASE_PATH=/ pnpm --filter @workspace/sundus-login run build
```

OpenAPI is the source of truth; generated React Query hooks power the UI and generated Zod input schemas validate the server. Tests exercise HTTP handlers against the actual development PostgreSQL database with disposable accounts. Cleanup deletes only test-generated identifiers and attempt keys, never existing business data. Tests do not need or print existing user credentials.
