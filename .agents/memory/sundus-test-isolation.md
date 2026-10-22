---
name: Sundus real database test isolation
description: Why database-backed integration and browser suites must not overlap.
---

Run real-database integration suites serially, and do not overlap them with browser tests that create disposable branch/product fixtures.

**Why:** These tests share the live development database. Interleaved fixtures change baseline row counts and sorted domain indices, creating false failures and risking incorrect cleanup even when each individual workflow is correct.

**How to apply:** Use uniquely tagged fixture rows and delete only those rows and their metadata references. Never restore an entire database/workspace snapshot as cleanup, because another user may have made valid changes during the test. Wait for browser cleanup before starting another database-backed suite.
