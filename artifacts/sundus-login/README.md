# Sundus Stock — live workspace

The approved Sundus layout now uses real six-digit-PIN authentication and live PostgreSQL operations. The original canvas and supplied `sundus_schema_and_seed.sql` remain untouched.

## Fixed accounts

There is no public signup, new-account invitation, or first-owner bootstrap. Owners can add employees through User Management → Add new, assigning an email, six-digit PIN, role and branch (for store roles). The server enforces owner-only creation and atomically creates linked business/authentication records. Seven initial `app_users` rows are linked to `sundus_auth_accounts.legacy_user_id`. The user-supplied PINs were installed as salted, peppered scrypt hashes only; no plaintext PINs are stored in this repository. Initial login identifiers:

| Existing user | Login email |
| --- | --- |
| Huda (Owner) | owner@sundus.example |
| Huda Barakat | huda.barakat@sundus.example |
| Suha Odeh | suha.odeh@sundus.example |
| Marwan Jaber | marwan.jaber@sundus.example |
| Rula Tamimi | rula.tamimi@sundus.example |
| Karim Nasser | karim.nasser@sundus.example |
| Dana Awad | dana.awad@sundus.example |

These `.example` identifiers are login names, not deliverable mailboxes. No email, SMS, Instagram, or WhatsApp messages are sent. Existing accounts can change their PIN using their current PIN. Authorized managers/owners can issue a single-use, 48-hour private reset link for existing accounts. PIN changes and resets synchronize hashes in both existing and auth tables and revoke other sessions. The former bootstrap command now always refuses.

`DATABASE_URL` and `SESSION_SECRET` remain required secrets. Do not print them. PINs use HMAC-SHA256 with the secret pepper, random salts, and scrypt. Persistent per-account and IP limits, eight-hour hashed sessions, HTTPS-secure HttpOnly/SameSite cookies, and exact-origin/custom-header CSRF checks remain in place.

## Data and transactions

Additive development migration: `lib/db/migrations/002_sundus_live_dev.sql`, already applied explicitly. No startup DDL, Drizzle push, destructive schema migration, or production migration script is used.

- `stores`, `items`, `store_inventory`, `app_users`, `reservations`, `sales_orders`, and linked `instagram_dms` are hydrated from the original relational data on every workspace transaction.
- `sundus_live_state` holds a **single row lock** for serialized MVP transactions. Its JSON metadata extends the legacy schema with multi-line order groups, allocation approvals, edit versions/history, translations, settings, fine-grained workflow statuses, and audit entries. It is **not** a replacement stock database.
- Successful commands mirror products, stores, stock counts, users, reservations, sent sales, and stock-update rows in the same transaction. The existing `available_stock` view therefore reflects real holds and physical consumption.
- `sundus_live_requests` binds idempotency IDs to authenticated actors and command fingerprints. Reservations and allocated orders additionally retain their workflow tokens.
- Atomic reducers in `@workspace/sundus-domain` run on the server. Frontend use of shared helpers is only display/validation; mutations await the authoritative API response. Failed commands cannot partially alter stock.
- The server ignores client-supplied actor IDs and derives branch edit scopes from the authenticated account. Managers/staff see their own branch stock and portions; agents see their own orders; online leads see their team; owners see company data. Hidden terminal portions still block unsafe whole-order edits. Preparation/dispatch is restricted to the assigned branch or owner.
- New reservations default to six hours. Only unconfirmed reservations expire. Reconciliation occurs inside server reads/commands; active pages refresh every five seconds. There is no independent expiry worker. Confirmed orders never auto-expire.
- Sent orders consume physical inventory once. Cancellation/expiry release holds once. New reservations cannot oversell. Explicit physical-count corrections may reveal a negative *available* balance, while physical on-hand remains nonnegative.

The initial counts, unchanged after migrations and fixture-cleaned tests, are **4 stores, 15 items, 60 inventory rows, 7 app_users, 0 reservations, 30 sales_orders, 0 stock_updates**, plus the seven mapped auth accounts. Only the seven requested account emails/PIN hashes were intentionally updated during provisioning.

## UI and limitations

All current operational screens use generated React Query hooks: stock, order cart/allocation, reservations, edits/cancellation, branch fulfillment, inventory corrections, products/categories/stores, existing users, settings, activity, and reports. Business state persists across reloads and is shared across sessions. Unsaved drafts remain local and are discarded on logout/account change. English/Arabic is synchronized with the real account screen. There are no demo-role selectors, mock time advancement, or simulation controls.

The 30 pre-existing sales rows are displayed as **read-only imported history** so original historical records are not rewritten or counted as new reservations. Their original schema has no historical unit-price snapshot or complete customer/employee attribution. Imported monetary values are explicitly estimated from known current catalog prices; they are not claimed to be audited historical revenue. New orders retain their saved prices. Unattributed historical sales remain unattributed, not assigned to invented users.

Routing/distances and notification delivery are not configured. Branch allocation is manual, based on live available stock; no fictional distances are used. Notification preference is persisted but does not send messages. The single-row lock and whole-state response are deliberate small-team MVP choices, not a high-throughput architecture. All operational writes should go through the API; externally deleting/reordering catalog IDs is not supported.

For Replit-managed production, review the development-schema diff in Publish without data overwrite. This work does not publish or provision a production database.

## Verification

```sh
pnpm --filter @workspace/api-spec run codegen
pnpm run typecheck
pnpm --filter @workspace/api-server run test:auth
pnpm --filter @workspace/sundus-login run test
pnpm --filter @workspace/api-server run build
PORT=5173 BASE_PATH=/ pnpm --filter @workspace/sundus-login run build
```

Backend tests use isolated disposable accounts/catalog fixtures and real HTTP handlers/PostgreSQL, not any existing user's credentials. They clean only fixture-owned data and metadata. Run them in the development workspace without concurrent catalog edits. Tests cover last-unit races, canonical actor/scope enforcement, relational availability, reloads/other sessions, atomic valid/invalid edits, catalog/store/settings persistence, expiry, sent consumption/idempotency, six-digit validation, reset concurrency, session revocation, CSRF, and persistent limits. Frontend tests cover real-component auth/language/navigation boundaries; shared reducer tests cover detailed order/accounting rules. Browser visual verification remains separate.
