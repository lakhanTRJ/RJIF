# Deployment, activation and rollback

The user has approved deployment of the complete release, including event management, provider profile links and registration search. No production changes have been applied by this workspace. Edition activation remains a separate controlled operational step.

## Prepare the release

1. Review the complete diff against the recorded India Forum baseline and reconcile any intervening live changes. Record a full immutable release SHA and the previous current-symlink target; a release SHA has not yet been created for this local work.
2. Use Node >=20.9.0. Install dependencies on Ubuntu with npm ci --include=dev; never copy Windows node_modules. Run lint, tests and build. Smoke-test sharp with a synthetic image on that runtime.
3. Restore an access-restricted production snapshot to staging on the same MySQL major version. Rehearse migrations and acceptance there. The local rehearsal used a separate MariaDB/MySQL-compatible server, not the production database.
4. Preserve all Razorpay current/legacy settings, webhook secrets, SESSION_SECRET and existing pass signing keys. Retain historical signing keys for previously issued passes.
5. Keep EVENT_OPERATIONS_ENABLED=false for the initial code switch. No demo/seed script may be run against production.

## Persistent storage

UPLOAD_DIR must be an absolute persistent directory outside releases. Operations private storage is the sibling ../event-operations-private relative to that upload directory. The service user needs read/write access; private files must never be exposed by an Apache alias or static middleware. Back up uploads, private storage, branding assets, environment and database together. Use restricted file permissions and verify the backup can be restored.

Review proxy upload/time limits for 12 MB private company documents and 3 MB photographs. Confirm self camera permissions and blob: private image previews in this virtual host's CSP without changing GemGold configuration.

## Approved migration and code switch

After explicit approval, schedule a brief maintenance window. Stop the service and take a consistent full MySQL backup with single-transaction/no-tablespaces, a restricted environment backup and persistent file snapshot. Verify the backups are nonempty and the restore procedure was rehearsed.

Source the existing service environment without printing credentials. Run npm run migrate -w server as the application user from the reviewed release. Migrations 038-051 are additive. MySQL DDL commits implicitly: a partially failed migration needs schema inspection and a reviewed repair; do not blindly rerun DDL or remove migration markers.

With the flag still false, switch current to the reviewed release, start the service and check /api/ready. Verify existing pages, awards, registrations, complimentary approvals, passes and payment verification. Do not perform a live financial transaction merely as an automated smoke test. Verify logs contain diagnostic codes, not credentials or participant data.

## Controlled edition activation

1. After acceptance/approval, enable EVENT_OPERATIONS_ENABLED=true and restart. The readiness endpoint then requires all operations migrations. This flag starts the notification worker and legacy registration reconciler: review queued recipients before enabling it.
2. Configure forum, edition, timezone, dates, venue, branding, operating hours, gates, individual staff/RMs, approved providers and representatives, booth/operator capacities and stations. NULL capacity means unlimited simultaneous meetings; it is not the registration limit.
3. Preview imports using explicit source order IDs and confirm the complete issued-pass cohort. Do not merge participants by similar names/companies/phones. Recheck live payment and complimentary approval states.
4. Verify source legacy DATETIME timestamps independently. The importer accepts only explicitly verified UTC. If the source uses another timezone, stop and prepare a reviewed conversion instead of labelling it UTC.
5. Preview/confirm historical first entries and completed meetings. Imported history preserves source provenance; it does not invent exit times or current presence. Reconcile ongoing legacy meetings before cutover.
6. Review readiness, then activate using the exact edition key. Only one forum/year edition owns automatic legacy linking. After activation, mapped old gate/provider writers reject writes and point to the new workflow. Unrelated editions are retained.
7. Check nominated test records: old QR validity, representative pass, gate entry/exit/re-entry, provider preview/start/complete/feedback, RM assignment and exports. Do not change actual customer attendance merely for a smoke test.

## Notifications

Email uses the configured SMTP service. WhatsApp needs separately approved DOUBLETICK_OPS_PASS_TEMPLATE and DOUBLETICK_OPS_ANNOUNCEMENT_TEMPLATE; optional DOUBLETICK_OPS_LANGUAGE defaults to en. Three body placeholders are participant name, event name and pass link/message. The OTP template is deliberately rejected for these messages.

Test with approved nominated recipients before general issuance. Provider API acceptance is not proof of handset delivery. Delivery-receipt webhooks are not implemented in this change. Queue failure history and retries are available; a retry may duplicate a message if the provider accepted it but its response was lost.

## Rollback boundaries

- Before activation/new operational writes, stop the service and return to the recorded compatible prior release with the feature flag false. Leave additive schema in place unless a separately reviewed restoration is required.
- After activation/operational writes, do not simply disable the flag or restore old code: that reopens legacy scanner writers and splits history. Stop operational writes, preserve the database/files, reconcile meetings/notifications and prefer a forward fix. Rollback requires a reviewed compatibility/data reconciliation plan.
- Never restore the entire database blindly after new payments or registrations: that erases customer/financial records. Preserve gateway evidence and review restoration/reconciliation separately.
- Do not rotate signing keys, restore obsolete Razorpay credentials or delete migrations as rollback steps.

## Acceptance and monitoring

Actual mobile camera/printed-code tests, SMTP/WhatsApp delivery, Ubuntu sharp load, production-version database rehearsal and expected peak-load measurement remain required. Dashboards poll every 15 seconds. The short edition-row transaction lock ensures consistency but is a throughput boundary. Monitor readiness, errors/latency, database lock waits, notification failures, scan conflicts and attendance totals. Retain the event team's manual fallback process.

## First release helper

Run scripts/deploy-event-operations.sh with the immutable release SHA and check mode, then deploy mode. It accepts only the recorded baseline or the isolated pass-spacing release. All Git inspection uses the rjif service account. It validates persistent storage, production configuration and native image processing; rehearses pending migrations in a temporary root-only database on the production MySQL runtime; backs up the final database, environment and media with RJIF paused; switches the release; and enables the global admin feature flag. It does not seed demonstration accounts or activate an event edition. Only rjif.service is stopped or restarted; no GemGold or Apache configuration is changed. Automatic application rollback is limited to failure before operational edition cutover and retains additive schema and backups.


## Registration tools follow-up release

Use scripts/deploy-registration-tools.sh with the exact immutable SHA and check/deploy modes to update the installed 1c60bcb event-management baseline. This update has no schema or dependency changes; the helper verifies that condition and requires all current migrations to be present. It retains the existing environment, feature flags, edition activation, assignments and operational data. It backs up the database while only RJIF is paused and supports application-only rollback to the baseline on startup failure. Do not use the first-release event-operations deployment helper for this update. Build pruning now uses --package-lock=false to avoid npm peer-metadata rewrites causing the tracked-file protection to reject the build.


## Coordinator-only production release

The user authorised deployment of Coordinated by while explicitly deferring the service provider login-email copy. The isolated coordinator branch is based on the verified email-free 4c50985 release. The deployment helper scripts/deploy-registration-coordinators.sh accepts live baseline 1c60bcb or 4c50985, verifies unchanged provider-email source files and dependencies, and permits only additive migration 052. It rehearses migration 052 on a protected production snapshot using the maintenance MySQL account, then pauses only rjif.service for a fresh backup and the live migration. It retains existing environment settings, payment credentials, passes, event configuration and activation status. On startup failure it restores the prior application symlink and leaves additive schema in place; never restore the whole database after new registrations/payments. No provider login emails are queued by this helper. No production changes have been performed from the local workspace.


## Draft delegate sync fix

The user authorised deployment of the automatic delegate sync fix after diagnostics confirmed a unique India 2027 draft edition and eligible issued passes awaiting linking. scripts/deploy-delegate-sync.sh is a code-only helper: it requires all existing migrations (including coordinator migration 052) to be present, verifies unchanged schema/dependencies and the deferred provider-email files, and accepts reviewed current baselines 1c60bcb, 4c50985 or d33b60f. It backs up the database and environment, briefly pauses RJIF and switches code without changing edition status, activation, settings or payment credentials. Normal server startup starts the existing sync worker, which now links eligible registrations to a unique matching draft edition as well as active editions. It does not send provider login emails or approve pending complimentary requests. Application-only rollback retains any newly linked event participants; do not restore the database after accepting new payments/registrations. No production deployment has been performed from the local workspace.


## Pass labels and coordinator Excel release

The user explicitly authorised deployment of pass labels and Coordinated by in the registration Excel export. Use scripts/deploy-pass-labels.sh with the immutable SHA and check/deploy modes. It requires migrations through 052, verifies that only migration 053 differs from the sync-fix baseline, and rejects deferred provider login-email source changes. It rehearses the pass-label table on a root-restricted copy of production, backs up the final database/environment with only RJIF briefly paused, applies 053 with the maintenance account, verifies application read access, switches code and checks readiness. Existing event activation/settings, payment credentials, QR hashes and memberships are retained. Runtime defaults for service provider representative passes become Exhibitor; labels do not grant permissions. Rollback restores only the prior application release on startup failure and retains additive schema/data. The provider login email feature is not included. No production changes have been executed from this local workspace.
