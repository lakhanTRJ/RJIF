# Implementation status

All changes are local on codex/event-operations-bsm. Production, AWS and GemGold have not been changed.

| Phase | Status |
| --- | --- |
| 1 Audit | Completed for the recorded source baselines; see 01-codebase-audit.md and audit-inventory.json |
| 2 Architecture | Documented in 02-architecture-and-plan.md; additive schema, default-off flag, role/edition boundaries |
| 3 Participant management | Source-keyed import, profile/camera uploads, private assets, provider onboarding, approvals and representative roster implemented |
| 4 QR passes | Individual photo passes, legacy credential compatibility, approval issuance, reissue/revoke and old PDF-route validation implemented |
| 5 Attendance | Gate IN/OUT/re-entry, booth auto-entry, correction ledger, grouped/live summaries and exports implemented |
| 6 RM portal | Individual accounts, bulk assignment, assigned-only editing, notes/follow-ups, provider directory and activity implemented |
| 7 Provider portal | Separate operators/representatives, private company files, profile revision review, representative edit popup, station selection and compact meeting views implemented |
| 8 Walk-in BSM | Explicit preview/start/complete/cancel, shared capacity, transactional cross-booth transitions, repeat visits, outcomes/ratings and feedback/history implemented |
| 9 Admin integration | Directory, approvals, settings, notifications/retries, private file upload, actor-labelled paginated audits and reports implemented |
| 10 Verification | Latest full run: 100 passed, zero failed, four pre-existing opt-in integrations skipped; final additional administrator-upload and legacy-pass assertions passed. See 03-local-verification.md |
| 11 Release preparation | Backup/migration/activation/rollback runbook prepared in 04-deployment-and-rollback.md; production acceptance and approval outstanding |

## Verification boundaries

Migrations 001-051 were applied to isolated local databases only, including a fresh-schema and no-op replay rehearsal. Lint, production build and full/production npm audits passed. Both audits reported zero vulnerabilities; ExcelJS test readers were replaced while retaining workbook assertions.

HTTP/MySQL checks cover source payment revalidation, unchanged legacy pass hashes, assignment denial, private file access, representative reapproval, account activation, capacity across devices, simultaneous scans, destination-full rollback, repeat meetings, pass PDFs, audit corrections, cutover and subsequent paid-registration linking. Browser checks used synthetic data only.

Real mobile camera/printed code tests, final provider mobile layout verification, nominated-recipient message delivery, Ubuntu/native dependency verification, production-version database rehearsal and peak-load measurement remain outstanding. No production-readiness claim is made from local tests alone.

## Operational boundaries

- Delegates have secure pass links without accounts; staff/RMs have accounts without passes.
- New editions start in draft and need explicit readiness/activation. Legacy timestamp import requires verified UTC provenance; current presence is never invented from a historical first entry.
- Edition-row locking serialises attendance and cross-booth changes for correctness. Capacity is configurable; load-test expected peak traffic.
- Notification transport tests were simulated; no live messages sent. WhatsApp acceptance is separate from actual handset delivery.
- Do not deploy or apply production migrations without the user's explicit approval.

## Provider profile links and registration search

Admin: Event Operations > Service providers > Share profile form. Copy the provider-specific link or revoke it. Links last 14 days, are stored as hashes, accept one submission and do not grant portal/operator access. Form company/booth are fixed; submitted details go to pending review while the last approved directory revision remains available. No email is sent automatically. This feature adds migration 051, applied only to disposable local databases so far.

Registrations now has a debounced server-side search for order/contact, company, GST, attendee and pass details. It combines with payment/complimentary filters and can find an older matching record outside the default latest 200 rows. Matching responses remain capped at 200 rows, as before.

Latest verification: 104 tests, 100 passed, zero failed, four pre-existing opt-in integrations skipped; lint/build passed. Browser checks confirmed link creation, form load and combined registration search filters with synthetic local data.


## Admin registration picker

Replaced manual source-order ID entry with an administrator-only searchable picker in Delegates > Import registrations. Supports payment, registration-type and import-progress filters, 25-row pagination, selection across pages, select-all-matching up to 500 registrations, attendee preview and confirmation. Uses existing preview/confirm import and preserves existing participant profiles and QR hashes. Issued pass prefixes scope the source records to the selected forum/year; legacy orders without issued passes cannot be safely assigned to a year and are not listed. No database migration is required. Automated verification covers role restrictions, archive/year/forum exclusions, orphaned pass handling, multiple attendees, repeated import, newly issued pass linking, literal search, paging and the batch limit. Browser preview verification was blocked by automatic approval review's usage limit and has not been claimed as completed.


## Registration attendee name corrections

Added Edit delegate names inside the existing Registration details popup. Administrators can correct individual attendees before or after event import. The transaction validates attendee ownership and original names to reject stale edits, updates linked event participant names, and records the correction reason and before/after names in audit history. Billing/contact names, payment records and QR credentials are retained. Existing downloaded PDFs need to be downloaded again to display a new name. No database migration is required. Integration coverage checks paid/offline registrations, CSRF and RM restrictions, cross-order tampering, blank/control-character names, stale edits, updated public pass links and unchanged commerce/QR records.


## Registration coordination

Added a Coordinated by column after Details in the registration table. Administrators can choose a saved person, create and assign a new person from a popup, change the assignment or clear it. People are reusable labels, not login accounts or relationship-manager memberships. Migration 052_registration_coordinators.sql adds a people table and a separate registration assignment table without modifying financial columns. Assignment changes and creation are audited; duplicate normalised person names are rejected. Local integration verification covers role/CSRF checks, persistence, reassignment/clearing, archived-order rejection, transactional create-and-assign and unchanged payments/QR passes. Migration 052 has been applied only to the isolated local test database, not production. The earlier code-only deployment helper must not be used for a release containing this migration.


## Draft-edition registration syncing

Production diagnostics showed India Forum 2027 was draft/ops_enabled=0 while paid and approved complimentary registrations had valid RJIF-2027 passes but no event links. Registration syncing now operates independently for a unique matching draft edition, or the matching active owner when present. It leaves edition activation, gate/meeting writers, payment status, QR credentials, existing profile edits and admin approval holds unchanged. Closed editions, archived/unpaid/unapproved orders and all-cancelled passes are excluded. Background reconciliation paginates unresolved orders and isolates per-order failures so an invalid batch cannot permanently starve eligible older registrations. The Delegates screen polls every 15 seconds. Duplicate draft editions for one forum/year are left unresolved rather than guessed. No migration is needed; the code fix has not been deployed to production.


## Printed pass labels

Added per-person labels: Delegate, Speaker, Exhibitor, Partner and custom text up to 40 characters. Existing service provider representatives default to Exhibitor. Labels are presentation-only and never change participant category, payment, approval, membership, capacity or QR credentials. A shared legacy-attendee mapping keeps Registration and imported Event operations labels consistent without copying values. Manual event participants/representatives have their own mapping. Admin controls appear in Registration details (Edit pass labels) and Event operations participant pass controls (Edit pass label). Digital views, downloadable PDFs and pass email PDF attachments use the same label. Migration 053_participant_pass_labels.sql is local-only so far; production deployment needs separate approval. Automated tests decode generated PDF text and cover legacy/imported/representative/custom labels, stale updates, access restrictions and unchanged commerce/QR data. Email verification uses an injected transport; no real emails were sent. Deferred service provider login-email changes remain excluded.


## Coordinator in registration Excel exports

Registration Excel downloads now include Coordinated by in both Registrations and Attendees sheets. The export queries read the current saved registration assignment; reassignment and clearing are reflected in subsequent downloads, while unassigned cells are blank. Coordinator values are typed as text, including formula-like names. Awards export columns are unchanged. No migration beyond the existing coordinator tables is needed. Verification covers workbook formatting and actual authenticated downloads before assignment changes, after reassignment and after clearing.

## Searchable RM assignment picker (local update)

The Relationship managers section now opens an Assign delegates dialog rather than requesting internal participant IDs. Administrators can search names, companies, email addresses and mobile numbers, filter unassigned delegates/current RM and registration type, select delegates across pages, and assign/reassign or explicitly remove assignments in batches of up to 500. The list shows current manager names and contact details. Selections include the observed assignment so stale browser requests cannot overwrite a newer allocation. Existing role and edition restrictions and assignment audit history remain enforced. No schema migration is required. Release prepared for AWS deployment; live deployment must be confirmed by the server output. Regression checks: 105 passed, 4 skipped; lint and production build passed. Use scripts/deploy-rm-assignments.sh against the reviewed pass-labels baseline 1361d3e.

## Relationship manager mobile portal (local update)

Opening /relationship-manager without a valid session now redirects to /relationship-manager/login before rendering delegate controls. Session validation has loading, retry and wrong-role states; expired sessions during delegate/provider requests return to the RM login. Logout returns to that same login. The API helper retains response status so callers can distinguish unauthorised requests without parsing error messages.

The RM login now has India Forum branding, password visibility, reset link and submitting/error states. The dashboard uses responsive delegate cards with photos/initials, attendance, meeting counts, phone/email links, search and pagination. Delegate popups separate Profile, Attendance & meetings, and Notes & follow-ups; provider tables adapt into labelled cards on phones. No schema migration or production changes.

Verified using the isolated local RM demo account: logged-out redirect, successful sign-in, delegate profile tabs, provider directory and logout. Checked phone widths 320/390 and desktop 1280; no horizontal page overflow at 320 or 1280. Lint and production build passed. API session-status/CSRF test and existing RM permissions/profile/assignment integration tests passed (3 tests). Preview uses only the isolated operations test database; notification workers were not started.

## Service provider notes and dashboard refresh (local update)

Both provider portals now offer Take notes instead of rating/feedback controls. Provider meeting tables and overview no longer display rating summaries. Completing a meeting opens a notes-only popup; saving closes it and the note can be reopened. Notes remain in the existing organiser-visible meeting/lead fields; historical ratings and old feedback records are retained. The legacy API now offers PUT /provider/meetings/:id/notes and accepts notes without a rating, preserving historical ratings when omitted. The older feedback endpoint remains compatible. No database migration.

Both workspaces have a light branded sidebar, compact phone navigation, clear overview cards and labelled meeting cards on phones. Existing scans, attendance, meeting start/end, representatives, company profiles and reports remain available.

Validation: lint and production build passed; full isolated regression suite 108 passed, 4 skipped. Added notes-only/preserved-rating/isolation validation tests and real operations completion with notes. Browser checked synthetic provider sign-in, phone layout, completed meeting notes, save auto-close and reopening saved text; no horizontal page overflow at 320 or 1280 pixels. Only isolated synthetic demo data was edited. Not deployed.

## Single-scan provider visit capture (local update)

Provider scans now record a completed visit immediately and open Take notes, without a Start/End Meeting step. Event operations uses a new transactional capture endpoint that validates the delegate pass/edition/operator, records missing attendance, closes legacy active records for that delegate and reuses an existing completed visit for the same company and edition. Two devices scanning concurrently cannot create duplicate visits. Captures have no measured duration and do not occupy simultaneous-meeting capacity. Notes remain editable with organiser visibility. Legacy provider scans opt into capture_only and reuse the existing scoped lead/visit; old clients and administrative meeting correction endpoints remain compatible.

Updated both dashboards to captured visitors and removed provider Start/End/Duration controls. Re-scanning the same delegate/company/event opens existing notes; it does not count another visit. No database migration or production deployment.

Validation: lint/build passed; full isolated suite 108 passed, 4 skipped. Real MySQL/API capture test covers simultaneous scan deduplication, attendance auto-check-in, notes persistence, representative/revoked pass rejection and no active occupancy. Updated legacy integration expectations for single-scan capture (that separate provider integration environment remains skipped in this suite). Local synthetic rehearsal dates were extended for preview only; production was not accessed.

## Three-dashboard review (local update)

See dashboard-review.md for the role visibility matrix and verified workflow. Removed obsolete live/average-duration/rating summaries, simplified provider default views, kept admin correction/history collapsed, and removed retailer-feedback controls from the RM activity view. Added own-membership provider routing to prevent landing on the wrong scanning dashboard; the account page is a separate explicit route. Fixed cancelled/limited-history visit counts, exposed provider notes only through existing scoped participant access, added pending-note totals and reduced polling on inactive sections. Enabled/open editions are preferred initially without preventing selection of another authorised edition.

Validation: lint/build passed; full isolated suite 108 passed, 4 skipped. Browser reviewed all three roles with synthetic accounts, including scan-to-notes, organiser notes, RM attendance/visits, account routing and logout. No production changes or migrations; physical camera validation on event phones remains an on-device check.

## Approved event email automation (local update)

The user supplied and approved both provider and delegate email copies. The earlier instruction to defer provider login-email copy is now superseded by this approval. Both templates, event/year personalisation and supplied support contacts are implemented; ordinary password reset copy remains separate.

Provider welcome emails are queued automatically when an active operator is assigned to an approved provider/booth, or when a pending assigned provider is approved. Earlier automatic welcomes are not repeated on ordinary edits. Admin can preview or explicitly resend login setup emails from the provider Operators tab.

Registrations now links to an event-scoped delegate-email preview. Eligible paid/approved complimentary/manual registrations with valid passes are included, including unimported eligible commerce registrations. Addresses are deduplicated, snapshot-checked and recorded in a new per-event dispatch ledger; current eligibility is rechecked at delivery. Delivery statuses/retries reuse the existing notification queue.

Migration 054 applied only locally. Production deployment needs a migration-aware procedure and explicit approval. No real email was sent. Full suite 110 passed, 4 skipped; lint/build passed. Browser checked both previews and mobile layout. See approved-event-emails.md for exact operation and verification scope.
