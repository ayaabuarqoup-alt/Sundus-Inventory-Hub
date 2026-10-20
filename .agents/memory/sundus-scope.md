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
