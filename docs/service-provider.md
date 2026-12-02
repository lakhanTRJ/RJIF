# Service Provider page

Direct unlisted URL: `/service-provider/`. Imported from the supplied handbook; no header/footer link or sitemap entry is added. Noindex metadata and HTTP headers remain enabled. The original fonts, images and GSAP libraries are bundled locally.

Booths and allocations are seeded by migration `026_service_providers.sql`. Blue/green booths can be booked. Sponsor booths remain organiser-assisted. Prices and 18% GST are calculated on the server; GSTIN is optional for booking; if supplied, it must be valid. Bank-transfer bookings reserve the booth as awaiting payment. Administrators confirm the exact amount and bank reference in **Service providers**. Razorpay uses the configured active account and the existing signed webhook. Pending reservations remain until paid or explicitly cancelled in admin; cancelling an online order requires a successful unpaid gateway check. Captured payments arriving after release require admin review if the booth is no longer available.

The checklist button opens a details/upload dialog. Six files are required: backdrop PDF, social PNG/JPEG, catalogue PNG, owner PNG, logo PDF and logo PNG. Each file is limited to 8 MB and checked by content signature. Files are stored in `service-provider-private`, a sibling of `UPLOAD_DIR`, outside public media. Only authenticated administrators can download them. Include this directory in production backups and ensure the service user can write to its parent. The existing handbook email sign-in preview is unchanged; it does not provide access control. This page is unlisted, not private.

Checklist submissions require only company/contact/mobile, profile, pass names and requirements, plus the six files; email, GSTIN, booth and website are not collected. Migration `027_service_submission_optional_fields.sql` allows an unassigned booth.

Deployment requires migrations 026 through 029 and rebuilt client. No additional Razorpay credentials or webhook URL are needed. No email/WhatsApp confirmation is sent by this feature. Tabloid advertising remains quote-only and cannot be charged at a zero price.

Validation: lint and production build; 61 standard tests passed with one opt-in integration test skipped. The opt-in local database integration test passed separately, covering idempotency, competing bookings, bank confirmation, simulated Razorpay signatures/webhook, private uploads/downloads and access control. It cleans up only its own fixtures and makes no live payment requests. Browser checks confirmed the checklist dialog, booth details and removal of the location section. Original mobile carousel overflow is retained from the supplied design.

Administrators can edit a booth display/company name and plain-text details in the Booth details table. Edits use a popup and update the public selection panel; payment/availability status is preserved. Requires migration `028_service_booth_details.sql`.

The Booths button opens the booth list in a popup. The editor includes booth name, price in rupees before GST, type, size and includes, along with company/display name and optional details. New checkout totals use the stored booth price; existing orders retain their original amounts. Requires migration `029_service_booth_fields.sql`.

Migration 033 marks existing company-named booths without active booking links as booked. Saving a company name in admin now marks the booth booked for floor-plan colour and availability, without changing any payment status. Clearing an unlinked company name restores available/sponsor status according to its tier; clearing a linked booking label does not release the booking. Hide booked booths hides booked SVG booths and their company labels only, retaining unassigned orange/purple sponsor booths.
