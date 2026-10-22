---
name: Sundus real team access
description: Owner-controlled employee creation and authentication for the live database workspace.
---

The seven supplied accounts remain the initial team, using six-digit PINs. The user authorized the Owner to add employee accounts and subsequently authorized Online Leads to activate their Add Employee form. No public signup or invitation-based account creation.

**Why:** The latest request extends employee creation to Online Leads, but does not grant them permission to create other leads, managers, staff, or owners.

**How to apply:** Owners may create employee roles; Online Leads may create only online agents in their own server-derived team. Branch roles require a branch. Preserve six-digit validation, bilingual design, rate limits and protected sessions. Never store supplied identities, PINs or other credentials in memory or committed provisioning scripts.

Online Leads are also authorized to view and manage their team employees and see online sales statistics across branches. Employee removal means revoking access, not deleting the account or its sales history; name edits and reactivation are allowed within the same team.

**Why:** The user requested an Employees tab with add/remove management and online sales statistics. Preserving historical records is necessary for reliable reporting; this does not authorize company-wide employee access or role promotion.

**How to apply:** Enforce the team boundary on the server. Revoked sessions stay revoked after reactivation. Distinguish completed online sales from walk-in sales and show unknown historical prices as incomplete, not zero or current catalog estimates.

Production provisioning remains an operator-controlled action, not public signup or first-visitor setup. Existing-account PIN resets do not authorize creating additional accounts.

**Why:** New employees must be deliberately created by an authorized Owner or Online Lead; there is no public provisioning or messaging integration.

**How to apply:** Require a deliberate approved provisioning path before live rollout. Never log or put reset tokens, session tokens, PINs, or personal account details into memory.

The user explicitly authorized connecting the app pages to the database. The deployed-app source may now use real stock/order data and mutations; the canvas prototypes must remain isolated.

**Why:** The later database-connection request supersedes the earlier design-only integration boundary.

**How to apply:** Preserve supplied SQL and original historical records; use additive metadata for newer workflow distinctions. Enforce scope and stock consistency server-side. Imported sales have no historical price snapshots, so label monetary estimates rather than claiming audited revenue.

Opening/closing manager counts and supply planning remain local drafts, not official stocktake records or submitted supply orders. Real transfers and reporting are now separately authorized; see [manager accounting](sundus-manager-accounting.md). Damage/returns and loss accounting still lack source ledgers.

**Why:** The earlier stocktake-only brief prohibited backend changes; the later manager brief authorizes real reporting and transfers but does not supply missing loss/refund ledgers. Inventing entries would misrepresent the available data.

**How to apply:** Keep those limitations visible. Obtain separate authorization before persisting official count sessions, submitting restock requests, or recording damage/returns and calculating financial losses.

The approved Count canvas belongs to Store Staff → Inventory & Movements, not manager or owner views. Its reviewed counts remain explicitly local drafts until an official stocktake workflow is separately authorized.

**Why:** Faithfully applying a design is not by itself authorization for a new approval workflow. Preserving local draft behavior avoids falsely claiming a manager has received or approved discrepancies.

**How to apply:** Keep the faithful Count interface backed by real branch stock for comparison, but label draft storage, review history and exports as local-only. Require separate approval before adding official submissions or automatic adjustments.

The later Online Order Preparation brief explicitly requires assigned-store staff and managers to see available customer details, overriding the earlier customer-hidden preparation design. This does not authorize company-wide customer access.

**Why:** Employees must verify products, quantities and customer-specific instructions before handover; the user now expressly requested these details.

**How to apply:** Expose only stored details on branch-authorized preparation responses; missing fields remain unavailable. Keep walk-in customer PII optional and unrelated/general staff payloads restricted. Ready is preparation only, never payment or actual handover.
