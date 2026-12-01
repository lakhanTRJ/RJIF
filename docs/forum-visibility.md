# Forum visibility

Admin > Homepage > Forum visibility has a Show South Forum on the public website checkbox and a separate Save forum visibility button. Migration 032 starts it hidden, as requested for the year without a South Forum event. Turning it on later restores the existing pages and navigation; no event content is deleted.

When hidden, public navigation (including Blog navigation) omits South Forum, its pages redirect temporarily (302) to India Forum, the sitemap omits those pages, and new South Forum checkout/product discovery is unavailable. The client also guards routes on local Vite navigation. Historical registration and issued-pass links and admin content remain accessible. Blog articles mentioning South Forum are preserved as historical editorial content.

The setting is administrator-only, requires CSRF on changes, and is audited. Public configuration responses are not cached. Open browser tabs should be refreshed after a change. Requires migration 032_forum_visibility.sql and a rebuilt client.

Validation covers hiding, reopening, preserved admin content, unavailable new booking, public route redirects, sitemap filtering, and authentication/CSRF/type checks in an isolated database. No external email or payment calls are made.
