# Local verification record

This work is isolated on codex/event-operations-bsm. No production migrations, deployments, messages or GemGold edits were performed.

## Completed checks

- Client and server ESLint passed.
- Vite production build passed, with operations screens and the QR scanner loaded as separate chunks.
- Full and production-only npm audit reported zero vulnerabilities.
- Latest completed regression: 104 tests, 100 passed, zero failed, four skipped. The skipped tests are pre-existing opt-in service-provider, provider-leads, forum-visibility and complimentary-approval integrations with separate database guards.
- Operations integration tests use only NODE_ENV=test, 127.0.0.1:3313 and rjif_operations_test. Test files run sequentially because edition activation intentionally forbids multiple active forum/year owners.
- Migrations 001-051 applied to a fresh disposable rjif_operations_fresh_test database on port 3313. Repeating migration execution applied nothing.

## Workflow evidence

HTTP/MySQL tests cover assigned-only RM access, account activation, provider isolation, explicit registration imports, preserved legacy QR hashes, payment revalidation, private photos and files, representative approval, PDF passes, revoked passes, IN/OUT and re-entry, simultaneous scans, shared meeting capacity, cross-booth transitions and rollback, repeat visits, feedback, exports, notification transport failures and cutover provenance.

Browser rehearsal used synthetic localhost data: admin directory/profile controls, actor-labelled audits, gate preview/check-in, provider scan/start/complete/feedback, representative edit popup, RM assignment/activity/provider directory, digital pass/photo and individual retailer feedback submission.

An earlier gate/RM 390px rehearsal showed no horizontal overflow. The final provider viewport override did not take effect, so its desktop screenshot is not evidence of final mobile verification.

## Remaining acceptance

- Actual Android/iPhone camera scanning of printed wristbands or badges in event lighting.
- Nominated-recipient SMTP and approved DoubleTick delivery tests; local notification transports were simulated and no real messages sent.
- Ubuntu sharp loading, production MySQL-version rehearsal on a restored snapshot, persistent private-file permissions and Apache CSP.
- Expected peak on-site load. Edition-row locking ensures transactional consistency but is a throughput boundary that needs measurement.
- Event-owner review of real imports, timestamp provenance, permissions, capacities and event-day settings.

The final regression rerun, including administrator private uploads and legacy pass PDF/revocation checks, completed with 100 passed, zero failed and four pre-existing opt-in integrations skipped. No production-readiness claim is made before the real-environment acceptance checks.

Provider-link tests cover company/edition scoping, preserved allocation/capacity, retained published revision, pending admin approval, reuse/expiry/revocation and idempotent single submission. Search tests insert an older order behind 200 recent fixtures and find it through order, literal wildcard company text, attendee and pass queries; paid/complimentary filters and archive exclusion remain enforced. Fixtures are removed after the tests.

Final release verification repeated after the provider profile-link fixes: lint, isolated integration/unit suite, production build and full npm audit passed. The suite contains 104 tests: 100 passed, 4 explicitly skipped legacy opt-in integrations. Linux deployment helpers pass bash syntax checks. Ubuntu native processing and production-version migrations are checked again by the deployment helpers before activation.


Coordinator-only release verification: the isolated coordinator branch passed 106 tests in total (102 passed, 4 explicitly skipped legacy opt-ins), lint, production build and production dependency audit (zero reported vulnerabilities). Shell syntax for the coordinator migration helper passed. ProviderAccounts.jsx, OperationsProviders.jsx and operations/notifications.js match the existing 4c50985 baseline exactly; providerLoginEmail.js and the new login-email buttons are absent from this release. Production migration rehearsal is performed by the AWS helper before stopping RJIF.


Draft delegate sync verification: 107 tests total, 103 passed, 4 explicitly skipped legacy opt-ins. Lint and production build passed. The dedicated integration test verifies the pass-issuance hook while draft, approved complimentary/offline delegates, blocked pending/unpaid eligibility, archived/cancelled sources, preserved admin holds and QR credentials, duplicate-draft ambiguity, active-owner preference, closed-edition exclusion, and background traversal past more than 50 unreconcilable source orders. The administrative directory polls every 15 seconds. This fix adds no migrations and retains the existing provider email implementation.


Pass-label and coordinator Excel release: 109 tests total, 105 passed, 4 explicitly skipped legacy opt-ins. Lint, production build and production dependency audit passed with zero reported vulnerabilities. The label integration test checks actual PDF text for Speaker/Partner/custom labels, default Exhibitor display, shared registration/imported labels, approval and role restrictions, stale edits, unchanged QR/payment data and emailed attachment PDFs through a simulated transport. Export verification checks current coordinator names in both sheets after assigning, reassigning and clearing, plus text-safe formula-like names. Migration 053 was applied only to the isolated local test database; the deployment helper rehearses it on the production MySQL runtime before applying it live. Shell syntax passed. Provider login-email files match the prior email-free baseline.
