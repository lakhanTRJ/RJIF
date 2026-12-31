# Approved provider and delegate emails

Local implementation; no live emails have been sent and no production migrations have been applied.

## Service provider welcome

The approved RJIF provider copy is in server/src/operations/eventEmailTemplates.js, including Amit Lakhani's supplied contact details. Company, registered login email, canonical login/dashboard URLs and an individual 24-hour single-use setup link are rendered for each recipient. Ordinary password-reset messages remain separate.

Saving an operator assignment queues the welcome email once the provider profile is approved (or has a still-valid approved profile snapshot) and the account/booth are active. If assignment happens while pending, approving/saving the profile queues the welcome then. Editing an already-welcomed provider does not repeatedly email/reset their setup link. Each operator receives their own email. Creating only a legacy account does not guess an event membership or silently grant access; assign it under Event Operations > Service providers > Operators.

Admin can preview the welcome copy and explicitly resend a fresh setup link from the Operators tab. Resending replaces earlier unused links. Notification history tracks queue/delivery failures. Automatic welcome deduplication is per event/account/email.

## Delegate bulk reminder

Registrations > Email registered delegates opens the event-scoped email preview. It is also available under Event Operations > Delegates > Email delegates. Admin reviews the event, message, eligible count, sample recipients, remaining audience and delivery status before sending.

Eligible recipients include paid and approved complimentary/manual delegate registrations with valid passes, including eligible commerce registrations not yet imported into operations. Unpaid, pending approval, archived registrations, cancelled/revoked passes, representatives and unrelated years/forums are excluded. Ambiguous unlinked legacy editions are not guessed. Missing attendee email falls back to the registration email. Shared addresses are sent one message with combined delegate names. No CC/BCC is used.

The audience snapshot is checked on submit. A later click queues only new addresses; existing jobs are not duplicated. Failed jobs can be retried. Eligibility/contact is checked again before delivery. Delivery is queued in the existing worker; sent status is not an inbox/read receipt. No scheduled recurring broadcast is created, and new registrations after the bulk action require sending the remaining audience again.

## Database and verification

Migration 054_operations_email_dispatches.sql creates an additive per-event campaign/job ledger with a unique recipient key. It was applied only to the isolated local test database. Do not use the previous code-only deployment helper for this update: production migration and deployment need explicit approval and a migration-aware release procedure. Older application rollback must account for queued template-key announcements rather than allowing an older worker to process them as generic text.

Tests: full isolated suite 110 passed, 4 skipped. The dedicated email integration tests cover approved-copy rendering, pending-before-approved welcome gating, repeated saves, personal setup links, recipient eligibility, shared-address deduplication, concurrent submissions, changed-preview conflicts, SMTP readiness, revoked recipients, and admin/RM boundaries. All delivery tests inject a fake sender. Lint and production build passed. Browser checked both previews, the registration shortcut and mobile layout; preview workers were disabled.

## Deployment

Use scripts/prepare-event-release.sh as rjif, then scripts/deploy-event-emails.sh FULL_SHA check and deploy as root. The helper requires the reviewed df77e16 baseline, checks tracked files and dependencies, rehearses additive migration 054 against a private database copy, backs up the environment and database, pauses only rjif.service, applies the migration with the maintenance account and checks application readiness. No email campaign is sent by the deployment script.

If startup fails, the helper holds unsent new-template jobs before restoring the previous application. It retains the additive schema and backups. After resolving the failure and deploying this release successfully, inspect held jobs in notification history before explicitly retrying; do not blindly restore a database or environment backup.

After deployment, assign an operator to an approved provider to queue its individual welcome, or use the explicit resend action for an existing operator. Send the delegate message separately through Registrations > Email registered delegates, select India 2027, review the audience and send. Delivery failures remain visible and retryable.
