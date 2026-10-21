---
name: Sundus scope and stock safety
description: User constraints on staged development and future reservation safety.
---

Store Staff walk-in sales and online preparation are separate workflows and transaction types sharing authoritative branch inventory. A visit is one multi-product sale; standard walk-in sales must not require customer personal details. The staff enhancement must not redesign manager pages.

**Why:** The user's branch-employee sales brief explicitly distinguishes these responsibilities and corrects the target role to Store Staff, not Store Manager.

**How to apply:** Keep online reservations/preparation separate from walk-in carts, receipts and metrics; both must obey atomic sellable-stock and exactly-once deduction rules. Never silently edit/delete completed sales.

Until branch hours/timezones are configurable, use Asia/Hebron calendar-midnight boundaries for walk-in daily reporting, not the employee browser's timezone.

**Why:** Branch configuration is absent; server-consistent business days prevent differing daily totals across devices and DST boundaries. Opening/closing shift reporting is not yet a defined business rule.

**How to apply:** Label the reporting timezone and midnight-day limitation. Do not invent refunds, net sales or shift-close rules when their underlying records/rules are absent.

Build only the step the user authorizes. Database setup does not authorize UI or reservation implementation. Preserve the supplied schema and seed data unchanged unless the user authorizes changes.

**Why:** The user explicitly requested step 1 only, no UI, and exact execution of the supplied SQL.

**How to apply:** Report seed discrepancies instead of changing data to meet an expected count.

Future reservations must never make available stock negative, including when two people reserve the last item simultaneously.

**Why:** The user explicitly requires protection against concurrent double-selling.

**How to apply:** When reservation work is authorized, enforce availability atomically; displaying calculated availability alone is not sufficient.

The user requires design approval before production implementation: clickable sample-data mockups only during the design phase. Sundus Stock is a responsive bilingual English/Arabic website, with mirrored RTL and a later PWA direction. Each role has at most three main screens, with at least 48px tap targets.

**Why:** The user wants feature-by-feature review before building, and staff must learn the tool in one shift.

**How to apply:** Keep prototypes isolated from the live database. Use the supplied furniture reference for visual language only, not its branding or content. Show connectivity, freshness, and offline-save states; never imply an offline reservation is confirmed.

The online-team frontend brief supersedes the earlier 24-hour hold default: new online-agent/online-lead reservations default to **6 hours**. Current assigned implementation scope is these two roles only, frontend mock data only, preserving existing work and other roles.

**Why:** The user explicitly narrowed their assigned responsibility and changed the default in the online-team brief.

**How to apply:** Use six hours in new online flows and their review/confirmation copy. Do not change the supplied database defaults or implement backend/auth integration without later authorization.

Online workflow distinctions: creation means Reserved (awaiting customer confirmation), not Confirmed. Only unconfirmed Reserved entries expire automatically or can be extended; each extension adds six hours to the existing expiry and requires a reason. Cancellation also requires a reason. Agents manage their own reservations; leads manage the whole online team and alone see its activity log.

**Why:** The user's remaining-features brief explicitly distinguishes reservation holds from confirmed orders and requires role-scoped management.

**How to apply:** Preserve these business rules in future backend implementation, including exactly-once release on expiry/cancellation and no unconfirmed-reservation expiry for confirmed orders.

Online leads may manage only online agents assigned to their own team, never owners, other leads, themselves, or outsiders. Adding an agent creates Invitation Pending in the mock frontend, not an actual sent invitation. Deactivation must retain all orders and history. The explicit Online Team navigation requirement extends the earlier three-screen limit for the lead.

**Why:** The user's team-management brief requires scoped account management without authentication or messaging integration.

**How to apply:** Keep permissions in action handlers as well as navigation, exclude inactive/pending members from active demo identities, and do not silently activate a pending invitation through reactivation.

Owner scope now includes nine sections in the same frontend demo, sharing state with online roles. Owners may manage other owners but cannot deactivate or demote their currently active account.

**Why:** The Owner brief explicitly expands the earlier role/screen scope while requiring existing online behavior to remain intact.

**How to apply:** Do not treat earlier online-only or three-screen limits as constraints on Owner work; retain frontend-only boundaries until explicitly authorized otherwise.

Physical-count corrections may reveal stock below reserved demand. Record the actual count and show the shortage without automatically cancelling reservations. Keeping a reservation does not restore physical availability.

**Why:** The Owner brief distinguishes recording physical truth from allocating stock; rejecting corrections would hide shortages.

**How to apply:** Prevent new over-reservation while allowing shortage corrections, require explicit reasoned cancellation, and release reserved demand exactly once.

Owners may change the default reservation duration for future reservations only; existing expiry timestamps remain unchanged and extensions still add exactly six hours.

**Why:** The Owner settings requirement explicitly separates configurable initial duration from established extension rules.

**How to apply:** Keep duration changes prospective and record old/new settings in activity history. Financial and employee metrics remain clearly labeled demo data.

Branch MVP: products/categories are company-wide; inventory, operations, employees and history are branch-specific. The online team stays centralized. Managers and staff cannot switch outside their assigned branch.

**Why:** The branch brief requires four independent branches without separate online teams or duplicated applications.

**How to apply:** Enforce scope in mutations as well as navigation; preserve Owner company-wide access and existing role restrictions.

Multi-branch orders retain original requested quantities separately from customer-approved quantities. Partial orders require explicit customer agreement before reserving revised quantities. Recommendations use manual city entry and fictional distances only.

**Why:** The user forbids silent partial confirmation and excludes GPS, delivery and inter-branch transport from this MVP.

**How to apply:** Validate allocations together, reserve only approved amounts, count company orders uniquely, and recognize demo revenue only for sent portions.

The unified cart has two final submission choices: Reserved for undecided customers and direct Confirmed for agreed purchases. Adding products never reserves stock.

**Why:** The employee-order brief explicitly requires one reviewed cart and direct preparation without introducing another status.

**How to apply:** Commit all allocations together; direct Confirmed orders retain stock holds but never auto-expire. Partial consent applies to both choices.

Order edits are allowed before terminal outcomes, with atomic stock revalidation and preserved request/approval history. Changed approved quantities require renewed customer consent. Changed Preparing lines return to Confirmed for preparation review; unchanged lines retain progress.

**Why:** The editing brief requires safe stock changes and clear handling of already-preparing orders without partial application.

**How to apply:** Credit existing holds during validation, preserve original expiry deadlines, and prohibit editing parents containing Sent, Cancelled or Expired portions. Use mock nearest-first proposals with manual overrides, never live-location claims.

Orders UI should show one concise parent card, with allocations and history in details. Creation and editing share one centered workspace with direct Reserve, Confirm and Save actions, not mandatory nested review dialogs.

**Why:** The user repeatedly found the earlier order cards cluttered and order creation/editing unintuitive, and explicitly replaced the mandatory review-screen interaction with inline validation.

**How to apply:** Keep filters above the list and essential summary fields on cards; avoid reintroducing per-line duplicate cards or dense allocation tables in the list. Keep edits open after saves; cancellation still requires reason and confirmation.
