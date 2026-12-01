# Shared complimentary company requests

Create a complimentary pass in Admin > Passes & fees with Require company approval enabled. Use one included person per pass and a redemption limit of 162 for approximately 81 companies. Copy the resulting shared link. The same link is sent to all companies. Existing free pass editors also offer approval for future requests; already-issued passes are unchanged.

Applicants can select 1 or 2 passes and provide attendee details. Pending requests reserve allocation capacity but do not mark the order paid, issue a QR pass, or queue a pass email. The checkout receipt and registration page state that organiser approval is required.

Admin > Registrations > Registration type offers Complimentary, Awaiting approval, Approved and Rejected filters. Open a request, review company/contact/attendees, and approve or reject. Approval marks the free order confirmed, issues passes and queues the existing pass email. Retry is idempotent. Rejection issues nothing and releases reserved allocation. Approved requests cannot be reversed through this action; this prevents silently invalidating issued passes.

The same normalized company name can hold at most two requested/approved passes on the shared product, including repeat and concurrent submissions. Company-name punctuation/case is ignored; a company deliberately using a different name must be identified during admin review. The shared link does not authenticate company identity. No OTP is required in this workflow.

Migration 030 is required. Existing legacy complimentary allocations retain their previous behaviour unless approval is enabled; this does not revoke existing passes. New approval allocations default to 162 total passes, which is editable. No hard limit of 81 company records is imposed.

Validation: regression suite, production build/lint, and an opt-in database integration test on an isolated localhost:3308 database. Integration verifies no early passes/email, quantity/company limits, concurrency, access/CSRF checks, approval idempotence, rejection, and filtering. Tests queue only synthetic emails; no worker or external provider runs in that isolated environment.

Migration 031 adds Maximum passes per company in both the creation form and existing free-pass editor. Set a whole number from 1 to 20 (default 2). The checkout divides this attendee limit by included members for legacy group passes. Requests and approvals read the saved limit; reducing it blocks oversized pending requests without revoking approved passes. The total redemption allocation remains separate.
