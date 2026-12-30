# Inventory lifecycle, media, and property website roadmap

Proposed 2026-11-06. This is a planning document, not an accepted ADR or a deployment record. Findings come from checked-out source and primary documentation; production settings and performance have not been verified.

## Product direction

Inventory owns the listing record, agreement metadata, marketing permissions, and ordered media library. Content versions customize destination presentation. The existing ForSale Tours app owns website layout and explicit published snapshots. A website should reference a canonical Listing ID and source version instead of creating another independently maintained listing.

Keep market status, agreement, visibility, approval, and publication independent, following ADR 005. The same Active listing can be private and covered by an open agreement. Expiring soon is a date-derived queue, not a market status. Archive is record retention, not a substitute for Closed or Expired.

## Dashboard and lifecycle

- Keep Active as the default view. Offer saved views for Drafts, Under Contract, Sold / Leased, Expiring Soon, Expired, and All Inventory. Private and Open Agreement are useful saved filters across these views.
- Keep four actionable summary cards: Active, Drafts, Under Contract, and Expiring Soon. Put Total in the results/header area. Sold / Leased gets a saved view and date filter rather than another permanent card.
- Show selected filters clearly, including their count scope. Preserve the current view in the URL and remember each user's last explicit choice. On mobile, use a compact view selector and filter drawer.
- Prioritize address, price/rent, status, agent, and next action. Put agreement type and visibility in compact readable labels; reveal secondary columns through a column chooser or details panel. Keep existing Needs attention and destination indicators useful rather than adding an oversized badge collection.
- Put overdue renewals, missing agreement dates, missing media, and required publication details into actionable Needs attention filters. Missing public-record lookup must not block a manually entered draft.
- Give details a persistent address/status header and clear destinations: Overview, Listing Details, Media, Marketing, Activity. Under Marketing, retain Content Versions and add Website publishing. Downloads follow the selected photo sequence, with numbered filenames; keep the recently implemented streaming Content Versions packages.

| Queue | Useful information and actions |
| --- | --- |
| Active | Market readiness, media completeness, current destinations, next showing or task |
| Under Contract | Accepted date, expected closing, contingencies/next action, linked transaction; retain Active Under Contract versus Pending underneath |
| Sold / Leased | Actual close date and price/rent, linked transaction, marketing history, optional reviewed public portfolio presentation |
| Expiring Soon | Days remaining, agreement reference, responsible agent, renew/extend action; proposed warning thresholds 30/14/7 days |
| Expired | Agreement history, renew or relist workflow, reviewed publication action; do not erase history or automatically delete media |
| Private | Audience/access controls, sharing history, media permissions; internal by default |
| Open Agreement | Recorded nonexclusive agreement/authority, dates, owner contact access rules, publication permissions |

Use business dates in America/New_York, including end-of-day behavior. The current Inventory expiration helper can expire Pending and Active Under Contract records. Review that policy explicitly: an agreement warning must not silently overwrite the transaction workflow. Distinguish extension of the current listing from a new agreement/listing against the same Property ID.

Closed should display Sold for sales and Leased/Rented for rentals. Under Contract may group Active Under Contract and Pending for navigation while retaining their distinct canonical values. See [RESO StandardStatus](https://dd.reso.org/DD2.0/lookups/StandardStatus/).

## Agreements and private access

Add dedicated agreement metadata; do not reuse `listingTerms`, which currently describes financing. Proposed fields cover agreement kind, execution/marketing-authority confirmation, start/end dates, document reference, and change history. Open means nonexclusive; lack of a signed exclusive does not establish an Open agreement or permission to market. Keep unconfirmed authority visibly incomplete until recorded. See [RESO ListingAgreement](https://dd.reso.org/DD2.0/lookups/ListingAgreement/).

Model visibility/audience separately from publication: internal, named recipients, optional expiring link, public. A forwardable link is not named-recipient access, and `noindex` is not authorization. Preview, media downloads, floorplans, videos, and website pages must apply the corresponding access rules.

Privacy prerequisite: Inventory's raw `/api/media/:projectId/:filename` route currently permits anonymous access with a one-year public cache header. A pocket-listing badge alone cannot protect those assets. Add asset ownership/publication checks and an explicit revocation/cache policy before offering protected private media. Previously downloaded or publicly cached bytes cannot be recalled merely by changing the origin route. The tour app already checks published-snapshot membership or edit authorization and uses private/no-store responses; preserve its gate.

## One media library, several presentations

Use structured asset roles: photo, floorplan, video, 3D tour, brochure/document. Store source ID/version, ownership, original filename, dimensions, type, caption/alt text, processing state, and stable ordering. Store floor/level labels where applicable. Destination versions reference the same asset IDs and may choose their own subset/order; do not duplicate original uploads per website or social account.

- Photos: drag to reorder, select cover, bulk upload with progress, clear retry/error states, original download, responsive preview, full-screen zoom. Preserve original bytes; non-destructive crops belong to presentation variants.
- Floorplans: image and PDF support, uncropped preview, floor selector, readable zoom, original PDF download. Do not treat small text/linework as a heavily compressed gallery thumbnail.
- Video: retain supported YouTube/Vimeo URLs. Optional native uploads use direct-to-Stream upload, processing state, poster, and ready/failed handling. Current Stream documentation describes adaptive 360p–1080p delivery; retain originals separately if downloadable higher-resolution masters matter. This requires a separate account/configuration/budget check, not assumed activation.
- Matterport: validate a supported model URL/ID and load the embed on intent. Keep it a distinct 3D tour type rather than an ordinary image. Private models need authorized private embeds; a standard public embed is not sufficient protection.
- Documents: separate public brochure/floorplan assets from confidential agreement or seller documents. Publication must select an allowed set rather than expose every uploaded file.

## Image delivery

Recommended fit: private R2 originals plus the Cloudflare Images Workers binding for controlled derivatives. The binding accepts an R2 byte stream, so originals need not become public. Start with a bounded width set such as 320, 640, 960, 1280, 1920, and 2560 pixels, constrained by source dimensions. Tune quality and formats with actual listing photos rather than one aggressive compression value. See [Images binding](https://developers.cloudflare.com/images/optimization/binding/).

Render `srcset` and accurate `sizes` so a phone, desktop, or high-density display selects an appropriate image. Include intrinsic dimensions/aspect ratio; prioritize the visible hero, lazy-load offscreen photos, and fetch large lightbox images when opened. Negotiate AVIF/WebP with a JPEG fallback. Preserve consistent orientation/color handling. Source quality limits final detail; do not promise enhancement of a poor original. See [responsive images](https://web.dev/learn/design/responsive-images).

Authorize the current asset/publication before serving a cached derivative. Key internal cache entries by immutable asset version, approved size/crop preset, and output format. For revocable media, keep browser responses no-store while caching derivative bytes internally. Any future long-lived public browser/CDN cache requires an explicit accepted revocation window. Never expose an unrestricted image proxy or arbitrary R2 keys.

Proposed acceptance: readable floorplan text; acceptable detail in interiors, windows, foliage, and dark rooms on mobile/desktop/Retina; no upscaling; no eager loading of the whole gallery or print packet. Target public-page field performance at the 75th percentile: LCP <= 2.5 seconds, INP <= 200 ms, CLS <= 0.1. These are targets, not measured results. See [Core Web Vitals thresholds](https://web.dev/articles/defining-core-web-vitals-thresholds).

See [media research](inventory-media-delivery-research-2026-11-06.md) for source findings, security/caching constraints, current product limits, pricing references, and account checks.

## forsale.tours and forrent.tours

Reuse `workers/forsale-tours`; checked source already supports a studio, media/PDFs, gallery, draft/published snapshots, branded/unbranded presentations, video/Matterport, sections, and durable inquiries. The checked configuration includes forsale.tours and admin.forsale.tours; forrent.tours routing/DNS/deployment is not verified or configured there.

Use one tour engine and studio with offering-specific public domains: `forsale.tours/<slug>` and `forrent.tours/<slug>`. Rental presentations use monthly rent, lease terms, and availability; sales presentations use sale-specific facts. Do not duplicate identities, listing records, or media between the domains.

Inventory's Website area should show create/connect website, preview, publish/update, published URL, QR code, print/brochure, and unpublish. Use source-version/change indicators. Reviewed website copy/layout may remain a published snapshot, but privacy and current availability must take precedence so an old snapshot cannot leak a newly private listing or imply a closed listing is available. URL changes need a redirect/history policy.

The HTML reference at `/Users/siddharthalama/Downloads/middle-village-property-tour-print-ready.html` was inspected as source, not rendered across devices. Preserve its photo-led hero, concise facts, overview, gallery, agent/contact section, and printable packet. Adapt it into a shared template driven by the same reviewed data snapshot as the website; avoid maintaining duplicated hardcoded facts in web and print markup.

Specific reference improvements: responsive image sources and intrinsic dimensions; only build/load the print gallery when printing; clear Photos / Floorplans / Video / 3D Tour navigation when assets exist; readable mobile facts and contact CTA; accessible gallery controls and carousel pause. The reference already accounts for reduced motion and hidden/modal states. Its inquiry flow opens mailto; reuse the existing tour app's durable inquiry submission and then plan notifications/CRM routing explicitly rather than implying that email creation confirms delivery or a showing appointment.

## Delivery sequence and verification

1. Lifecycle and privacy: independent filters/fields, saved views, deadlines, audited transitions, protected media routes. Verify combinations such as private+Active, open+Pending, missing expiration, New York date boundaries, and expired agreement with an ongoing transaction.
2. Media quality: metadata/roles, derivatives and responsive rendering in Inventory and tours, ordering and original downloads, readable floorplans, private/revoked media tests. Benchmark real photos and mobile/desktop behavior before selecting final quality presets.
3. Connected property websites: canonical Listing linkage, shared assets, common template, sale/rent domain routing, explicit preview/publish/unpublish, availability/privacy updates, print from the same snapshot. Verify draft isolation, unbranded output, rental field labels, contact delivery state, and broken/removed assets.
4. Optional native video and richer automation: Stream uploads/playback, processing/webhook validation, private access windows, inquiry notification/CRM delivery with deduplication and observability. Confirm account enablement and spend before activation.

Before any implementation deployment, follow each affected repository's required test/typecheck/build/review workflow. For this workspace, AGENTS.md requires `npm test`, `npm run typecheck`, and `npm run build`, then deployment through the Wrangler skill. This planning change does not deploy or modify application behavior.
