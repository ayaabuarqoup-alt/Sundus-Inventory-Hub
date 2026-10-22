---
name: Sundus manager authorization and accounting
description: Manager production scope, least-privilege transfer approval, and financial-source limits.
---

The comprehensive manager enhancement brief supersedes the earlier frontend-only boundary for manager reporting and inter-branch exchanges. Opening/closing stocktakes remain local drafts unless separately authorized; do not conflate them with real stock transfers.

**Why:** The user explicitly requested PostgreSQL-backed transfers/loans and branch-authorized reporting, while permitting unsupported financial inputs to remain unavailable.

**How to apply:** Extend the existing app, not the isolated canvas. Preserve staff sales, online preparation, owner access, original seed data and the separate Count draft boundary.

Transfer approval defaults to the Owner; participating managers may request transfers and confirm only their own branch's dispatch/receipt duties.

**Why:** No prior manager transfer-approval permission existed. The brief requires least privilege instead of inventing cross-branch approval authority.

**How to apply:** Pending requests allocate nothing; approval reserves without moving physical stock. Apply those holds consistently to all existing selling/reservation workflows. Dispatch, receipt and loan returns are distinct audited movements, never sales.

Historical imported sales have no reliable sale-price snapshots; retain valid sold quantities but do not use current catalog prices as historical revenue. Costs, sales refunds, discounts and expenses are not supplied ledgers.

**Why:** Calling partial/estimated amounts gross revenue or profit would misrepresent the actual data and violate the brief.

**How to apply:** Keep unknown amounts distinct from zero. Report saved walk-in and online amounts without double-counting imported or linked sales, and expose missing-input limitations in summaries, rankings and exports.
