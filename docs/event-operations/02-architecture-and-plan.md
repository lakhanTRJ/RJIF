# Event operations implementation architecture and phased plan

## Scope and release boundary

Build inside India Forum's existing React/Vite, Express, MySQL/mysql2 and versioned SQL migration workflow. GemGold is a functional reference; Prisma, Redis, manufacturer scheduling and delegate logins are not introduced. Existing CMS, SEO, awards, Razorpay account binding and registrations remain authoritative.

All development/migrations/tests initially run against a separate disposable local database with synthetic data. The live website and production database are untouched. Production migrations and release activation require the owner's explicit approval after local acceptance and a reviewable release.

## Data design

Use `ops_` table names to keep new operational data distinct from legacy commerce tables.

- `ops_event_editions`: immutable forum + edition key, event name, start/end, timezone, venue, branding, operating status (draft/open/closed), feature activation. Multiple editions of one forum may exist in one year.
- `ops_event_days`, `ops_gates`, `ops_categories`, `ops_outcomes`: dated hours/gates and configurable category/outcome dictionaries, always scoped to edition.
- `ops_participants`: delegate or provider_representative; source registration kind, name, photo asset, designation, company, contacts, WhatsApp, address geography, business category and interests; approval state. A delegate may reference an existing `order_attendees.id`; this is an adapter, not a duplicate checkout or a user account.
- `ops_passes`: participant/edition, public pass ID, status, revocation/reissue relationships, credential hash, optional unique `legacy_pass_id`. Existing delegate QR URLs/signatures/hashes remain valid through the compatibility resolver. Representative passes do not require a commerce order.
- `ops_provider_organisations`, `ops_provider_profiles`: stable organisation identity and edition-specific onboarding/approval revision. Existing checklist details and booked company names provide source data, not automatic profile approval.
- `ops_booth_allocations`: edition + booth code unique; links an approved provider and optional source booking/legacy booth. Capacity NULL means unlimited; an integer enforces the chosen limit. Never update a prior allocation into the next event.
- `ops_representatives`: participant links for the provider's approved roster, photo/contact details and status. Separate `ops_operator_memberships` map authorised `provider_accounts` to edition/organisation/booth, with operator capacity.
- `ops_staff_memberships`: staff/RM/admin event permissions, profile/contact fields and defaults. Existing administrator maps to Super Admin; existing editor/publisher permissions remain CMS-only.
- `ops_rm_assignments`, `ops_assignment_history`: current unique assignment per delegate/edition and immutable reassignment history. RM edit permission is configured independently of account activation.
- `ops_participant_notes`: event-scoped internal notes/follow-ups with author, visibility, due date and status. Providers never receive RM-only notes.
- `ops_attendance_movements`: append-only IN/OUT source, participant, edition, local event date, UTC instant, actor and gate; correction links/reason. `ops_presence` is the locked per-day/current-state anchor. Invalid OUT is rejected; duplicate IN is a no-op, re-entry creates another IN after OUT.
- `ops_meetings`: actual start/end, participant, edition, provider, booth, operator, optional station, explicit in_progress/completed/cancelled state, source compatibility link, outcome/rating/interest/discussion/follow-up. No scheduled start, availability slot or booking request table.
- `ops_meeting_history`: every start, completion, auto-completion, cancellation/correction and feedback amendment with actor/reason; records are not hard-deleted.
- `ops_request_results`: edition + actor + operation + UUID request key, request-payload hash and response reference. Replaying one request never toggles state or creates duplicate records; using one key for a different request is rejected.
- `ops_assets`: validated file metadata and opaque private storage keys; access resolves the requesting actor's participant/provider membership before reading a file.
- `ops_notification_jobs`, `ops_notification_attempts`: typed purpose, channel, recipient reference, provider message reference, status/retry metadata. No OTP/credentials in application logs; keep sensitive payloads private.
- `ops_audit_log`: protected actor/action/entity/reason metadata for administrative operations; read access is Super Admin only.
- `ops_feedback_links`: hashed, expiring, revocable, single-purpose meeting feedback grants. Delegates never need an account.

## Compatibility adapters and migration rules

1. Bootstrap an edition explicitly. Do not infer timezone or date from display text and do not enable an edition automatically.
2. Import attendees by source primary key and edition, using unique constraints and a preview/reconciliation report. Keep payment and complimentary approval sourced from commerce.
3. Link every legacy pass to its participant without altering pass_number, qr_token_hash, order/payment IDs or its public URL. Gate/booth validation checks both old pass cancellation and live order eligibility.
4. Import gate first-entry history as source `legacy_import`; do not invent departures or claim that imported attendees are inside a future day's venue.
5. Preserve existing provider leads/ratings and meeting start/end times as labelled legacy history. Unknown cancellations/outcomes remain unknown; never fabricate historical data.
6. Build future-edition booth/profile/operator associations alongside the old ones. Do not repurpose the old provider year, booking or immutable company key.
7. New operational routes are behind `EVENT_OPERATIONS_ENABLED` and edition activation. Existing provider/gate flows remain available until that edition has passed migration and acceptance checks. Only one workflow may write live movements/meetings for an activated edition.
8. Migrations are forward-only and additive where possible. Backfills are explicit idempotent commands with dry-run output, not a production-startup side effect.

## Authentication and authorisation

Use existing MySQL-backed session and CSRF patterns. Login role and auth_version are re-read from the database. New RM role is denied access to legacy admin APIs except session/logout. New APIs deny by default:

| Actor | Allowed operational scope |
| --- | --- |
| Existing administrator / Super Admin | All enabled editions; permission/account changes, audits and corrections |
| Relationship manager | Assigned delegates in assigned editions; permitted profile fields/photo uploads; approved provider profiles; own internal follow-ups |
| Gate staff | Assigned editions/gates; participant lookup and validated IN/OUT; no payment editing, RM reassignment or meeting corrections |
| Provider operator | Active memberships in own organisation/edition/booth; own approved representatives; delegate details for current scan/own meeting history |
| Delegate / representative without account | Only pass/feedback resources authorised by the individual scoped credential |
| CMS editor/article publisher | Existing publishing scope, no new participant/operations permissions |

A disabled or reassigned account loses access on its next request. Queries and downloads use the same edition/assignment predicates. Account activation/reset grants are hashed, expire and are consumed once; activation does not create event passes.

## API and frontend boundaries

- `/api/ops/admin/*`: editions/settings, participant directory/import, providers/approvals, representatives, memberships/assignments, attendance, meetings, notifications, reports and audits.
- `/api/ops/rm/*`: own session/profile, assigned participant search/detail/permitted updates/photo, notes, assignment-scoped activity and approved provider directory.
- `/api/ops/gate/*`: assigned events/gates, credential/manual lookup, IN/OUT, recent movements and restricted attendance search.
- `/api/ops/provider/*`: own profile/revision/assets/representatives, scan preview, explicit meeting start/complete/cancel, feedback and exports.
- `/api/ops/public/*`: individual pass view/PDF/photo and optional meeting feedback, each requiring its purpose-bound credential.
- React admin Event Operations area with shared edition selector and compact cards/tabs/pagination. Dedicated `/relationship-manager/` and gate views; extend `/provider/` for profile, roster and walk-in workflow. No delegate portal.

Responses containing participant data use no-store. Uploads are MIME/signature/size checked and stored outside public media. All tokens and search query strings are redacted from HTTP logs. Empty fields remain empty.

## Transaction and concurrency rules

Attendance locks the edition/participant/day presence anchor, validates the pass's current approval/payment state, handles the idempotency record, and writes movement + presence + audit atomically. Use UTC persistence with the event timezone to compute the event-local date. Administrative corrections append compensating/corrective records with mandatory reason; they do not mutate the original scan history.

Meeting Start is explicit after a read-only scan preview. It locks the delegate's event activity anchor, relevant operator/booth capacity anchors in a consistent order, and the idempotency record. Validate edition, pass, participant category, provider membership, operating settings and capacity. If the delegate is in another active meeting, close that meeting and release its capacity with an automatic-transition reason. If not currently inside, write a source-labelled booth IN movement. Insert the new in-progress meeting, capacity allocation, history and response reference in one transaction. If the new booth/operator cannot accept the delegate, roll back the entire operation, leaving the old meeting and attendance unchanged.

Complete and Cancel lock the same anchors, release occupancy exactly once, record actual end/duration and append history. Repeat completion is idempotent; a repeated QR scan remains a preview and cannot end/start a meeting. Feedback amendments are audited and do not change duration. A configurable operator capacity belongs to the operator account/membership, not to a browser cookie; logging in twice cannot bypass it.

## Phases, deliverables and acceptance

| Phase | Deliverable | Acceptance gate |
| --- | --- | --- |
| 1 Audit | This audit, inventory, dependency/route/schema map and identified gaps | Source references verified; no GemGold or production mutations |
| 2 Foundations | Edition/settings schema; explicit permissions; private asset/logging boundaries; feature activation; migration and import strategy | Existing role tests pass; invalid editions/roles denied; private credentials absent from logs |
| 3 Participant management | Source-keyed directory/backfill preview; contact/interest/photo forms, camera capture; provider onboarding/approval and representative roster | Paid/complimentary/manual/spot source links reconcile; RM/provider cannot access others' data |
| 4 Passes | Unified resolver; representative issuance; branded photo passes/PDF; manual issuance/reissue/revoke | Previously issued delegate credentials still scan; cancelled/unpaid/incorrect-edition credentials rejected; staff/RMs have no passes |
| 5 Attendance | Transactional IN/OUT, re-entry, source-labelled auto-entry, corrections and live dashboard | Duplicate/retry/concurrent scans do not double-count; invalid OUT rejected; date/category reports reconcile |
| 6 RM portal | Accounts/memberships, bulk assignments, allowed profile editing, notes and engagement views | Reassigned/unassigned delegates disappear from RM reads, writes, photos and exports immediately |
| 7 Provider portal | Profile revisions, private files, operators, representative passes and scan-preview screen | Strict organisation/edition isolation; authorised operators distinct from representatives |
| 8 BSM | Explicit walk-in starts, configurable capacities/stations, auto-close previous meeting, outcomes/ratings/follow-ups and admin corrections | Competing starts serialize; full new-booth capacity rolls back auto-close/check-in; repeat visits and retries are correct |
| 9 Admin and notifications | Event Operations dashboards, notifications/retries, audit views, report filters and XLSX/CSV | Metrics and reports match shared queries; writes logged; unconfigured WhatsApp templates fail visibly rather than sending inappropriate templates |
| 10 Verification | End-to-end synthetic local rehearsals and regression results | Commerce/awards/public SEO unchanged; browser/mobile and camera acceptance; no cross-edition/role data leaks |
| 11 Release preparation | Backup, migration/backfill, feature activation, smoke checks, rollback and operator guide | Reviewable pinned release; owner approval before production migrations or deployment |

Each phase keeps a local verification record in `implementation-status.md`. Unfinished features are reported as unfinished; a schema or UI placeholder does not count as a completed workflow.

## Required release evidence

Capture current release SHA, schema version, row counts, order/payment totals, pass counts/hash reconciliation and current event settings before production work. Back up MySQL and private files. Rehearse migrations/imports twice against disposable copies; validate idempotence. Activate one edition only after fixture-free local verification, pass compatibility checks and owner approval. Rollback initially disables the operations feature and restores the previous application symlink; avoid a blind database restore after accepting live payments or attendance writes. Preserve additive tables and new audit/movement data for reconciliation.
