# Dashboard review: single-scan event workflow

Local review only. No production settings, migrations or live data were changed.

| Role | Default workspace | Kept out of the everyday view |
| --- | --- | --- |
| Administrator | Attendance, delegates, providers, issued passes, captured visits, missing notes, assignment and export controls | Live meeting/average-duration cards, provider ratings; corrections and audit history are collapsed. Historical reports and optional retailer feedback remain available. |
| Service provider | Own event/booth, scan visitor once, captured visits, take/edit notes, company profile, representatives and report download | Start/end/cancel controls, capacity prompts, ratings and duplicate legacy dashboard for approved active event operators |
| Relationship manager | Assigned delegates only, contact/photo/profile, attendance, actual providers visited, provider notes, own internal notes/follow-ups and approved provider directory | Active-meeting counters and retailer-rating/feedback forms |

## Issues corrected

- Main provider login now routes approved active event operators into the event workspace. The account/password page remains accessible separately without a redirect loop.
- Initial edition selection prefers an enabled open edition, while preserving explicit edition selection and access to drafts.
- Dashboard visit counts exclude cancelled activity. The participant activity summary counts all provider visits rather than only its most recent 100 displayed records.
- Admin and provider overview show notes still to add. Provider notes are visible to admin and to authorised RMs for their assigned delegates.
- Inactive dashboard tabs no longer poll unrelated delegate/meeting lists. Provider session expiry clears stale data and returns to login.
- Removed misleading started/ended duration presentation from the main single-scan views. Legacy administrative records and corrections are retained.

## Verification

- Full isolated regression suite: 108 passed, 4 skipped, no failures. Separate provider integration database and other opt-in cases remain skipped in this run.
- Production build and lint passed.
- MySQL/API checks covered active/inactive provider routing, company/event boundaries, RM assignment scoping, notes persistence, attendance auto-check-in, duplicate scans and dashboard totals.
- Browser rehearsal with synthetic admin/provider/RM accounts verified provider auto-routing, direct scan-to-notes, separate account page, admin overview and notes with collapsed correction/history, assigned-delegate RM activity, and logout.
- Reviewed mobile layout at 390px and checked RM page overflow at 320px and 1280px. Physical camera scanning on event devices was not exercised in this browser rehearsal.

The single-scan capture and this review are local changes pending deployment. No database migration is required.
