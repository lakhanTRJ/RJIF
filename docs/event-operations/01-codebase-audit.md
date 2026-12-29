# Event operations and walk-in BSM: codebase audit

## Audited baseline

India Forum: `2dacab2d8b5ae1d493de19b51cb3947547f9bd16`, branch `codex/awards-invitations`. The repository root is an older `lakhan-development` checkout with unrelated/unreleased modifications; it is not the implementation baseline. Work is isolated in `codex/event-operations-bsm` under the attached event-operations worktree.

GemGold reference: `a3b69f159af1a355687273bf29384e52d84b8ee1`. Reference source is read-only. No data, secrets, migrations or integrations are shared between the projects.

`audit-inventory.json` records the source inventory and explicit routes: 136 India Forum source/migration files and 127 routes; 89 GemGold files, 96 explicit routes and 32 Prisma models. Counts inventory the source; they are not a claim that either system already satisfies this brief. Environment credentials and actual customer records were not read or exported.

## Functional comparison and reuse decisions

| Area | India Forum implementation | GemGold reference | Decision |
| --- | --- | --- | --- |
| Public website and SEO | `client/src/pages/reference/*`, `server/src/seo.js`, `seoPages.js`, existing CMS | Separate portal SPA | Preserve India Forum pages, brand, routes and SEO; add private operational routes only. |
| Registrations and money | `routes/public.js`, `manualRegistration.js`, `complimentaryApprovals.js`, account-bound Razorpay integration | Legacy imports / spot-registration profiles | Keep commerce authoritative. Do not create fake paid orders to issue representative passes. |
| Participant identity | `order_attendees` plus registration company and contact fields | `ParticipantProfile`, `EventParticipant` linked to `User` | Add edition-scoped participant directory linked to existing attendee IDs. Delegates have no login accounts. Never deduplicate customers using name/mobile alone. |
| Event identity | Forum strings and human-readable dates; provider `event_year`; pass ID year | `Event`, `EventScheduleDay`, timezone and operating hours | Add immutable event-edition IDs and explicit dates/timezones; year alone cannot distinguish two events. |
| Roles and sessions | `admin_users` roles, bcrypt, MySQL sessions, CSRF; separate `provider_accounts` | Typed roles, organisation memberships, activation/password flows | Keep existing login/session foundations; add explicit operations permissions, RM role, event memberships and account activation tokens. |
| Pass credentials | `passService.js`: purpose-scoped signed links, dedicated signing keys and legacy signature validation, stored credential hashes | `pass-credential.ts`: hashed random tokens and signed public pass views | Preserve previously issued valid QR credentials. Add a unified resolver for legacy delegate and new representative passes. Staff/RMs receive accounts only. |
| Pass presentation | `DelegatePassPage.jsx`, PDF generation in `passService.js`, individual links, email attachments | `EventPass.tsx`, `EmailedPass.tsx`, photo and category presentation | Extend existing branded pass with photo/designation/category; public viewing uses a scoped pass credential, never a participant ID alone. |
| Attendance | `AdminCheckIn.jsx`, `/api/admin/check-in/*`, `digital_passes.checked_in_at`, `pass_checkin_events` | `attendance.ts`, `AttendanceMovement`, `EntryScanner.tsx`, `LiveAttendance.tsx` | Add append-only IN/OUT ledger, daily presence and idempotent movement requests. Legacy first-entry fields remain compatibility summaries. |
| Service provider onboarding | Booth bookings, checklist details/files, operator accounts, scoped private download handlers | `ManufacturerProfile`, organisation approval/profile editing, catalogues/gallery | Add structured profiles, approval revisions, representative roster and controlled operator membership; link existing bookings/booths. |
| Walk-in meetings | `providerMeetings.js`, `ProviderMeetings.jsx`, transactional scan toggle, feedback/rating, unlimited simultaneous meetings | `meeting-service.ts`, `scan-service.ts`, operator/station locks, meeting history | Replace automatic scan toggle only within enabled operations editions: scan previews delegate; explicit Start/Complete/Cancel. No advance requests, booking slots or scheduling. |
| Capacity | Unlimited in current India Forum release; booth row serializes scans | Manufacturer walk-ins use slots/stations with hard-coded capacity two | Configurable booth capacity with NULL meaning unlimited; per-operator capacity defaults to one, may be increased explicitly. Do not inherit GemGold's fixed two stations or time slots. |
| Relationship managers | None | `RetailerManagerAssignment`, RM dashboard/profile editing and photo capture | Add individual RM accounts, edition memberships, current assignments, assignment history, edit permission and assigned-delegate-only queries. |
| Feedback | Per-meeting notes, 1–5 rating and last lead-note summary | `meeting-feedback.ts`, outcome enums, bilateral feedback | Keep existing feedback/ratings. Add outcomes, interests, discussed products and follow-ups, plus optional scoped delegate feedback links. |
| Notifications | `email_jobs` + `emailWorker.js`; SMTP; DoubleTick subscriber OTP | Outbox, activation templates, worker delivery history | Reuse queue/retry pattern. OTP template `code23` cannot substitute for a pass/announcement template. WhatsApp delivery requires an appropriate approved/configured template. |
| Reports | Registration/award XLSX, provider leads/meetings XLSX, gate CSV | Attendance, engagement and feedback report UIs | Add shared edition-scoped report queries; apply the same authorisation to screens and exports. |
| Private files | Service checklist assets already outside public media; CMS media is public | Validated images and gated photo routes | New participant/profile/private documents use protected asset storage; never put them in the public CMS `/media` directory. |

## Important gaps and risks confirmed in source

1. Gate scans only set a pass from active to checked_in; no OUT/re-entry state or daily presence. A checked_in pass is not evidence that a participant is currently inside.
2. Manual gate lookup does not independently join/check the order payment status. The new unified resolver must check paid/approved status on every lookup, including manual IDs.
3. Provider scans are restricted to `RJIF` / India and the provider year, and immediately toggle meetings. New explicit starts must supersede this only for migrated/enabled editions.
4. Provider scope is currently `(booth_code,event_year,company_key)`. `service_booths.code` is globally unique and booth/year can be updated. Future editions require immutable booth allocations; editing the old booth must not transfer historical meetings or access.
5. Existing attendees do not have designation, photograph, interests or RM assignment. Missing details must remain empty, not fabricated.
6. `requireAdmin` has special cases for publishers and gate staff but otherwise permits an authenticated role. Adding RM to the database enum without a fail-closed middleware change would expose CMS/admin routes.
7. The readiness probe enumerates only 12 older migrations through 034. It can report ready while newer features lack their tables. Operations readiness needs its own explicit schema requirement and activation gate.
8. HTTP logs currently contain `req.originalUrl`, including query strings and private pass/account-link path tokens. Operations introduces more sensitive queries; redact private routes/queries before extending it.
9. General upload `/media` is public. It is suitable for existing public website assets, not for delegate photos or private catalogues.
10. Existing PDF/QR generation reconstructs a signed credential from the current key. Credential compatibility and reissuance must be tested during signing-key changes; do not silently replace stored hashes or invalidate issued passes during data migration.
11. Account creation and staff permission changes already have audit patterns, but there is no complete attendance correction/meeting cancellation history. Add immutable event-operation audit records.
12. `docs/provider-leads.md` describes an earlier consent-checkbox/no-attendance-write workflow. The new brief intentionally changes this: booth starts can record attendance, but must label the source as booth auto-check-in rather than pretend it was a gate scan.
13. Live API access and production database inspection were not necessary for this source audit. Actual data completeness, current AWS schema, approved WhatsApp templates and device camera operation remain explicit pre-release checks.

## Behavioural differences from GemGold that must not be copied

- No delegate account, OTP login or retailer portal.
- No meeting requests, pre-booking, availability slots, auto-matching, appointment schedules or future reservations.
- No QR passes for administrative staff or RMs.
- A new meeting at a different booth completes the delegate's previous active meeting, with a recorded automatic-transition reason. It does not erase the old meeting or invent feedback.
- Missed entrance check-in is corrected through a source-labelled attendance IN movement when the walk-in meeting starts.
- Configured capacity replaces both GemGold's fixed two stations and the previous India Forum global unlimited rule, and is applied only to the configured edition/booth/operator.

## Verification baseline

Existing suites cover commerce, subscriber discounts, complimentary approval, invitation waivers, role restrictions, signed credentials, imports and provider isolation/concurrent scan retries. New suites must add explicit start/complete transitions, edition isolation, auto-check-in, previous-meeting closure, presence ledgers, representative passes, private assets, RM reassignment and exports. Payment confirmation, pass compatibility and historical row counts are regression gates for every release.
