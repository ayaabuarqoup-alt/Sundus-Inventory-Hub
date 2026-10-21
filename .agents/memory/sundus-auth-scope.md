---
name: Sundus real team access
description: Fixed-account authentication and authorization for the live database workspace.
---

The user now requires seven fixed accounts with six-digit PINs, using the identities/roles/branch assignments they supplied. No signup or invitation-based account creation.

**Why:** The later explicit fixed-login request supersedes the earlier four-digit, invitation-only onboarding choice.

**How to apply:** Preserve the bilingual design, rate limits and protected sessions. Treat authenticated account mappings as authoritative for roles/branches. Never store supplied identities, PINs or other credentials in memory or committed provisioning scripts.

Production provisioning remains an operator-controlled action, not public signup or first-visitor setup. Existing-account PIN resets do not authorize creating additional accounts.

**Why:** The user wants login with exact fixed account information; there is no authorized production-account provisioning or messaging integration yet.

**How to apply:** Require a deliberate approved provisioning path before live rollout. Never log or put reset tokens, session tokens, PINs, or personal account details into memory.

The user explicitly authorized connecting the app pages to the database. The deployed-app source may now use real stock/order data and mutations; the canvas prototypes must remain isolated.

**Why:** The later database-connection request supersedes the earlier design-only integration boundary.

**How to apply:** Preserve supplied SQL and original historical records; use additive metadata for newer workflow distinctions. Enforce scope and stock consistency server-side. Imported sales have no historical price snapshots, so label monetary estimates rather than claiming audited revenue.
