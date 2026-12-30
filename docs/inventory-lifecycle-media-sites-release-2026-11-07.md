# Inventory lifecycle, media, and property websites release

Implementation of the approved November 6 roadmap. Inventory and the tour Worker deployed November 7, 2026.

## Delivered behavior

- Active-first dashboard with Active/Drafts/Under Contract/Expiring Soon cards, Sold / Leased, Expired, Private / Pocket, Open Agreements and All Inventory views. Independent agreement, visibility, attention, warning-window and closing-date filters; URL and per-user view persistence. Mobile filters and listing summaries remain readable.
- Dedicated listing agreement, tri-state marketing authority, agreement reference, expected close, availability and next-action fields. Agreement dates use New York business dates. Pending/Active Under Contract retain their status after agreement expiry and show attention; public media checks agreement expiry independently. Visibility changes are explicit, audited, revision checked and cannot be bypassed by ordinary or collaborative form saves.
- Private media access checks precede R2/cache access. Raw originals and confidential documents require editing permission; shareable media uses current publication or scoped-link permission. Read-only shares no longer return seller/private data or editor tokens. Private/pocket/revoked-authority listings cannot grant shared-link editing.
- Existing R2 originals retained. Photo/floorplan/document roles and dimensions, PDF floorplans, responsive image sources, bounded Images derivatives, internal immutable derivative caching and authorized-original fallback. Existing Content Versions ordered streaming packages are retained.
- Inventory Publishing → Website creates/refreshes a private tour draft, opens studio/preview/print, publishes a reviewed current draft, shows publication/access state, and unpublishes. Tour drafts reference Inventory media without duplicating uploads. Canonical facts are locked to Inventory; media/order/role changes invalidate the source fingerprint.
- One tour engine serves sales and rental domains. Rental presentations use monthly rent, availability and lease terms. Floorplans support images/PDFs; video and Matterport embeds load on intent. Print images are created on request. The existing QR component supplies branded/unbranded website QR downloads in the studio.

## Verification

- Inventory: 26 suites / 181 tests pass. Typecheck and production build pass, including the separately typed browser bundle.
- Workspace: 106 suites / 858 tests pass. Workspace typecheck/build and the tour app's separate typecheck/build pass. Existing Workspace bundle-size warnings remain; no Workspace Worker was deployed.
- Disposable local D1/R2 and local-only identity fixture: Inventory → private service import → public website/media succeeds. Changing the listing to Private makes the public tour unavailable and blocks media immediately.
- Browser checks at desktop and 390 × 844: Active default, Draft/Open view and URL synchronization, mobile width, private Website status and hidden public URL, draft refresh, authenticated private preview, responsive image markup and deferred print gallery. Screenshots are local QA artifacts under `/tmp/inventory-roadmap-qa/`.
- Tests cover tenant/credential boundaries, stale publication, locked canonical facts, source-media references, authority revocation before transforms, format/preset bounds, New York agreement deadlines, read-only token removal and rental field mapping. A synthetic one-pixel photo was used for local functional checks; these checks are not a real-photo quality benchmark or field Core Web Vitals measurement.
- A separate real Cloudflare Images remote preview successfully resized a synthetic 640-pixel PNG to a 320-pixel WebP response. The temporary preview was stopped after verification. This validates the service integration rather than a representative photo compression ratio.
- Independent agent review found agreement-expiry and rental-field mapping problems; both were corrected. Root review also corrected media fingerprint freshness, refresh revision checks, transform fallback, publication/access status presentation and mobile filter sizing. `git diff --check` passes in both repositories.

## Explicit remaining choices

Native uploaded video through Stream and automated inquiry email/CRM delivery are optional follow-ups; this release retains working video/Matterport links and the durable tour inquiry inbox. No paid Stream activation or external social account connection is assumed. Shared links are explicitly forwardable; named-recipient ACLs and timed invitation expiry are separate from the existing Private / Shared link / Public controls. Previously downloaded or publicly cached originals cannot be recalled.

## Deployment record

- Previous Inventory version: `be8a0e33-20a0-4f58-9527-632d5828777c`.
- Previous tours version: `f39848cc-ca50-4ca2-a5e4-80a8a0afe34b`.
- Deploy only Inventory and the tour Worker. Preserve existing unrelated Workspace changes and existing Durable Object exports/migrations. Apply only the additive Inventory media metadata migration and the tour source-link unique index after checking current schemas.
- Applied Inventory `016_media_roles_dimensions.sql`: three additive columns, three successful queries. Applied tour `0002_inventory_source.sql`: unique source-listing index, two successful commands. Existing listing/photo records were not deleted or republished.
- Configured the same dedicated `TOUR_SERVICE_SECRET` in both Workers without displaying its value. No temporary credential file is retained. Both domains were verified active in the existing Cloudflare account.
- Inventory deployed version: `a69c9d80-a86f-4581-a801-772336b193ca`, at `https://inventory.primeamericarealestate.com`.
- Tour deployed version: `58e0ca53-f138-4f7c-9ec0-38a4090f2882`, serving forsale.tours, www.forsale.tours, admin.forsale.tours, forrent.tours and www.forrent.tours.
- Read-only production smoke: Inventory redirects anonymous dashboard requests, serves both scripts, and rejects source API requests without credentials. Both tour domains serve their home and healthy database-backed API; www.forrent.tours redirects to the canonical host, admin.forsale.tours opens the studio, and the internal website route rejects a missing service credential. No synthetic production listings were created. The authenticated publication/revocation flow and credential-forwarding contract were verified in the disposable full-stack environment.
