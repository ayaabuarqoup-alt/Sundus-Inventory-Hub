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

## Store-staff walk-in sales

The staff-only **In-store Sales & Daily History** section is separate from online order preparation. It uses the real assigned-branch catalog and sellable inventory, and requires explicit price/quantity review before saving. Manager inventory tabs/navigation and owner Add Employee are unchanged.

`003_sundus_walkin_dev.sql` was applied explicitly in development. Receipt parents and price-snapshot metadata reference existing `sales_orders` lines (DM null); physical deductions and `stock_updates` audit entries commit in the same transaction. Walk-in lines are excluded from online/imported hydration to prevent duplicate stock consumption or invented online orders. Existing online/imported reports remain unchanged; this staff dashboard reports walk-in transactions only.

GET/POST `/api/sundus-workspace/staff-sales` requires an authenticated `store_staff` account. Branch and employee derive from the session; client prices are expected review values, never authoritative. Receipts preserve employee/branch/time/product/code/quantity and integer-cent prices/totals. The global workspace row is locked before the actor, matching online commands. Activity flags, prices, physical stock and online holds are checked under that lock. Price changes require a new review. Identical actor/branch/payload/request-ID retries return the original receipt.

Uncertain network results lock the basket and retain the exact request in actor-keyed session storage, across reloads in the same browser tab, until an identical retry retrieves its receipt. No unknown response is called successful. Do not clear browser storage while recovering a checkout; closing the tab may lose the recovery draft, so check persisted history before recording that visit again. No customer personal details are requested; staff online-preparation responses redact customer contact fields.

Daily totals use PostgreSQL `AT TIME ZONE 'Asia/Hebron'`, including DST. No branch opening hours are configured, so a day is calendar midnight to midnight. History is date-filterable and paginated (100 receipts/page). Gross recorded sales, transaction count and units are real. Refunds/cancellations are not implemented for walk-in receipts; net sales is explicitly not calculable, not a fabricated zero-refund figure. Completed receipts cannot be edited/deleted. No seed history is converted into staff receipts.

## Assigned-branch online preparation

Store staff/managers use **Online Orders / Orders to Prepare**, separate from walk-in checkout. The owner can use it in a selected branch; company-wide management remains unchanged. GET/POST `/api/sundus-workspace/preparation` is restricted to the assigned branch (owner may select any branch). Online roles retain their existing order UI and shared activity feed but cannot mutate this API.

No schema migration was needed. Branch-portion checklists, per-line status/note/actor/time, readiness and append-only preparation history live in `sundus_live_state.metadata.preparation`; existing `sundus_live_requests` provides idempotency. All changes use the same global-row transaction lock and existing lifecycle/mirror. Progress records no new sale and does not deduct inventory. Start changes confirmed lines to Preparing. Ready requires all current lines Prepared, valid approval and enough physical stock for **all** active holds of each product. It is not payment, dispatch or completion. Actual handover explicitly transitions the whole branch portion to Sent exactly once. Legacy Sent commands cannot bypass readiness for a portion once this flow is active.

Scoped versions include line IDs, quantities, stored amounts, statuses, product identity, real instructions/messages and order revision—not global polling revisions. Concurrent/stale saves return 409 with the latest scoped order. Unsaved browser drafts are retained for explicit comparison/reload, not silently overwritten. Changed order quantities/instructions invalidate prior Prepared/Ready marks. Closed portions reject changes. Preparation issues are persisted in the shared activity visible to authorized owner/online roles; no external notifications are sent.

This endpoint intentionally exposes only assigned-order customer information needed for preparation; general staff workspace responses remain redacted. Stored name/contact/city/source are shown, numeric phone contacts get a call link, reservation notes supply product instructions, and linked Instagram messages/handles are read from the existing relationship. Delivery address and general customer instructions are not currently captured; missing values are labeled “Not supplied”, never inferred from contact/city. Images, variants, delivery fees, discounts and final totals including those fees are likewise unavailable, not invented. Unit prices use genuine saved order amounts; legacy reservation catalog estimates remain explicitly unavailable even after progress is saved. Historical imported sales do not become preparation tasks.

## Verification

```sh
pnpm --filter @workspace/api-spec run codegen
pnpm run typecheck
pnpm --filter @workspace/api-server run test:auth
pnpm --filter @workspace/api-server run test:staff-sales
pnpm --filter @workspace/api-server run test:preparation
pnpm --filter @workspace/sundus-login run test
pnpm --filter @workspace/api-server run build
PORT=5173 BASE_PATH=/ pnpm --filter @workspace/sundus-login run build
```

Backend tests use isolated disposable accounts/catalog fixtures and real HTTP handlers/PostgreSQL, not any existing user's credentials. They clean only fixture-owned data and metadata. Run them in the development workspace without concurrent catalog edits. Tests cover last-unit races, canonical actor/scope enforcement, relational availability, reloads/other sessions, atomic valid/invalid edits, catalog/store/settings persistence, expiry, sent consumption/idempotency, six-digit validation, reset concurrency, session revocation, CSRF, and persistent limits. Frontend tests cover real-component auth/language/navigation boundaries; shared reducer tests cover detailed order/accounting rules. Browser visual verification remains separate.
