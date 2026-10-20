---
name: Sundus scope and stock safety
description: User constraints on staged development and future reservation safety.
---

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
