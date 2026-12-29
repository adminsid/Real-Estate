# Listings workspace and public presentation

The Listings directory is a compact, paginated workspace with My Listings, Brokerage, Drafts, Needs Review and Archived views. Market status, property type, agent, price and sorting live in a filter panel. Table actions stay reachable; narrow panels use cards. Search, filters and pagination remain in the URL, while table/card preference and return scroll are remembered.

Listing details use Overview, Activity, Media & Documents and Sharing. Inquiry/showing screens, related deals, open houses, email routing and calculators load when opened. The existing Inventory editor and document vault remain the authoring interfaces. Market status, broker review and publication audience stay separate. Sharing offers public/invitation links, device sharing, email HTML, email composition and QR codes. Invitation tokens are included only for invitation audiences, even when a public listing retains an older invitation token. The restored branded flyer uses a preview before printing, a hero and supporting-photo strip, company logo, agent portrait and contact block, and one- or two-page layouts. Print output escapes source text and includes only provided facts and photographs.

Public URLs always fetch the allowlisted public listing response, including when the visitor is signed in. They use a scrolling layout on both desktop and mobile. The gallery spans the available page width and opens an uncropped full-viewport viewer with previous/next controls, arrow keys, wheel/trackpad browsing, touch swipe, thumbnails, zoom and Escape/Close focus restoration. Photos never advance automatically. The contact action is reachable on mobile; inquiries retain source attribution, idempotent submission identifiers and explicit optional marketing consent. Sending an inquiry does not confirm a showing appointment.

## Public information

No generated map coordinates, invented neighborhood/walk scores, stock-house fallbacks, sample office addresses/phone numbers, automatic mortgage estimates or fabricated names are used. Missing property values stay missing. Public description/contact fields omit recognized placeholder text. Maps load only after request and require supplied valid coordinates; otherwise the actual address can be used for directions. Tours/videos load only on request. Invalid or unpublished links and unavailable agent links have explicit states. Public browsing is requested explicitly and is scoped to the hostname's verified brokerage tenant before pagination in Inventory.

## Loading and ownership

Inventory owns listing identity and the underlying data. Its optional directory=1 API performs tenant-scoped filtering, count and pagination, then reads media for only the selected page in a batch. Existing callers retain the default listing API contract. Status filters account for automatic expiration using the existing New York business-date rule. Workspace preserves server totals and forwards the authenticated identity. The short-link refinement adds migration `067_listing_public_links.sql`; existing Inventory listing storage stays authoritative.

Recent private listing resources use a bounded 30-second memory cache isolated by tenant, user, role, permissions and assistant scope. Mutations invalidate cached resources. Search is debounced and old requests are aborted. Public resources revalidate and are never filled from private caches. Main route, internal detail, public view and optional tools are separate chunks.

## Verification

Synthetic Chromium checks cover 1024/1280/1440 desktop widths and 390 mobile width, reachable actions without document overflow, pagination/search reset, four detail sections, documents and related deals, public share links with retained invitation tokens, signed-in public-data isolation, deferred secondary requests, no automatic Story progression, explicit inquiry consent, missing coordinates without invented map markers, public browsing, and unavailable listing/agent links. Real SQLite tests cover source-directory scope, counts, pagination, property classification and expiration. Gateway tests cover public DTO allowlists, metadata propagation, hostname tenant scope and unavailable-public-map protection. Print/email output tests cover text escaping.

## Stable links and public identity

My Listings and Brokerage default to Active & Coming Soon; selecting All statuses is explicit. Drafts, Needs Review and Archived do not inherit the default active filter.

The share dialog separates **Listing agent link** (`/p/address-slug`) from **My branded link** (`/s/code`). Original links show the canonical Workspace listing-agent profile and route inquiries using the same ID/email resolution. Shared links show the selected presenting agent and route inquiries to that active tenant member, while retaining original brokerage/agent attribution. The viewer's signed-in state never changes the public experience. Existing long links and `/p/listing-id` links remain supported.

Aliases are tenant scoped, persistent and never reassigned; edits to the address do not break issued links. Invitation-only paths use 128-bit random capabilities, keep the underlying invitation token server side, and revalidate publication, archive status, token rotation and active presenting-agent membership on each access. Incoming inquiry attribution is resolved server side from the stored link. QR codes are generated locally in the browser using the MIT-licensed `qrcode-generator` package, loaded only when the QR tab opens.

Company logos use the existing public tenant-logo proxy. Agent portraits use canonical Workspace profile URLs; missing portraits remain absent. Public footers and flyers use the unmodified official HUD GIF from [Equal Housing Opportunity Graphics for Printing](https://www.hud.gov/contactus/hudgraphics), specifically [HUD's fheo150.gif](https://www.hud.gov/sites/dfiles/FHEO/images/fheo150.gif), stored at `public/images/equal-housing-opportunity.gif`. The symbol is an official image asset, not a code-drawn replacement.

## Listing loading and rich email copy

The photo count sits beneath the hero rather than covering its center. Email layout copy writes both `text/html` and `text/plain` using ClipboardItem, preserving a branded card when pasted into a supporting email editor; unsupported browsers copy readable property text and the link. The card includes only supplied photos, facts and agent identity, with the selected original/presenting contact.

Private listing resources deduplicate in-flight requests and reuse a bounded, tenant/user/role/permission/principal-scoped memory cache. Directory links prefetch on pointer intent or keyboard focus. An authorized detail response includes canonical branding and available existing share paths using the Inventory project already fetched. Share links prewarm while the property is read; their bounded five-minute cache is keyed by listing version, approval, effective market status, archive state, audience, invitation token and full authentication scope. Current source visibility, review and archive/expiration are checked before preloading stored paths.

Workspace detail HTML no longer waits for public OpenGraph lookups. Public listing HTML reuses its live validated context as escaped JSON initial data, includes image/module/style hints and uses `Cache-Control: no-store`. Public rendering no longer immediately refetches that same context. Client navigation without initial data uses one combined public context request for property, branding and original/presenting agent. Returning focus revalidates access; inquiry submissions retain server-side validation. No persistent public response cache is introduced.

A controlled Chromium repro with 150 ms mocked API latency changed repeated share opening from 214 ms and two link requests to 37 ms and zero additional link requests. These are test-harness timings, not production latency claims. Separate browser checks cover initial public data without a duplicate property request and focus revalidation after access becomes unavailable.

## Sharing controls and inquiry delivery

Sharing now puts share links first, followed by an explicit inquiry-delivery summary for brokerage management. The listing-agent link's current CRM owner is resolved using the same canonical agent lookup and brokerage fallback as public submissions. A missing Workspace agent mapping is explained rather than presented as an agent-owned CRM destination. My branded link is the existing way to route new contacts to the presenting user's CRM; existing contact ownership still requires brokerage review where necessary.

Email alert recipients are configured separately. The screen shows the saved effective recipients, marks unsaved changes, keeps input after a failed save, and updates its saved summary from the server response. GET and PUT return the same complete settings shape. Listing-agent email delivery uses the canonical agent resolver, excluding stale creator IDs and unrelated profiles. Recipient changes apply to new submissions and do not change CRM ownership or repair an attribution error.

Broker review and visitor access are grouped under a disclosure. Submission is offered to the creator or management for drafts and requested revisions; approval and change requests are offered to management while review is pending. Approval uses an inline confirmation and change requests collect required notes. Saved outcomes are visible, approved listings no longer show resubmission actions, and the Inventory editor link is labeled as such rather than implying an in-place publication toggle. Public access still requires the source audience and broker approval.

Verification includes real-schema email-setting save/read/submission tests and browser checks for saved recipients after reload, failed-save input retention, original versus branded link explanations, review submission, approval, requested changes, and 1440/390px layouts.
