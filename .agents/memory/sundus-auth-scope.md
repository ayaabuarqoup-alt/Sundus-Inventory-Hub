---
name: Sundus real team access
description: Authorized authentication scope and separation from the original mockups and inventory.
---

The user explicitly chose phone/email plus a four-digit PIN and invitation-only accounts instead of managed sign-in when graduating the Login canvas into a new app.

**Why:** Keeping the selected sign-in method was a consequential choice confirmed by the user. This authorizes real authentication for the new app, not wholesale production conversion of existing mockups.

**How to apply:** Preserve the approved bilingual login design and custom authentication. Keep the supplied inventory schema/data unchanged and separate from new account-access persistence. Never assign authentication rights from the prototype role selector or enroll seeded app_users automatically.

Initial Owner provisioning is an operator-controlled action, not public signup or first-visitor setup. Invitations and reset links are manually delivered; no messages are sent.

**Why:** Public bootstrap would let an arbitrary visitor claim ownership. There is no authorized messaging integration or production-account provisioning yet.

**How to apply:** Keep initial setup workspace-only and require a deliberate approved provisioning path before live rollout. Never log or put invitation tokens, session tokens, PINs, or account personal details into agent memory.

The Online Team design was integrated into the authenticated app as an explicitly labeled local demo, not a live inventory integration. Demo role exploration must never change the real account or its access rights.

**Why:** The user selected the complete frontend-demo canvas after cancelling the live-stock scope question. Faithful design integration did not authorize new inventory or reservation backend writes.

**How to apply:** Keep Account management backed by real authentication, demo orders memory-only, and clear demo state on logout or account changes. Ask for authorization before connecting demo mutations to real stock.
