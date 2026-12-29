# Inventory photo disappearance diagnosis

Inspected November 13, 2026. Diagnosis only; no application fixes or deployment.

## Confirmed production failure

Affected guest URL: https://prime.searchtolive.com/p/286dd77a43334bcaa3534dc5430251b7

The context API succeeds for 6419 Myrtle Avenue and returns 34 media records. Its `private: true` flag identifies an invitation-only alias. All 34 unique photo URLs return HTTP 404 with no guest session; the hero response is JSON `{"error":"Not found"}`, not image bytes. The guest browser initially constructs the gallery and subsequently shows “Photos are not available,” with no property image elements remaining. An existing signed-in Chrome session displayed the photos. The user also confirmed the failure after clearing browser cache.

The user additionally confirmed missing images while logged into Workspace on the listings page. The authenticated directory was accessible in the connected browser; the code and local handler probes establish the separate Workspace/image identity mismatch described below.

The main chain is: a valid share alias authorizes listing metadata → the browser requests bare Inventory image URLs without that authorization → Inventory denies them → the gallery permanently removes each failing URL for the current mount.

## Root causes

### 1. Invitation access does not reach image requests

`worker/lib/listing-public-links.ts:158` resolves the invitation alias with its stored token. `worker/index.ts:727` fetches the invitation listing successfully, but returns its media URLs unchanged. `src/utils/media.ts:19` makes relative media URLs point directly at Inventory. Neither the alias nor an invitation capability is applied to those image requests.

Inventory's new `canReadMedia` guard (`listing-input/src/index.ts:2387`) requires publication permission, a valid media access token, or an authorized Inventory identity. Knowing a valid Workspace share URL does not automatically authenticate a separate request to Inventory. This is the confirmed trigger for the supplied guest link. It affects thumbnails, hero, full-screen viewer, and other consumers of these same URLs.

### 2. One image error permanently removes the image from the gallery

`src/components/inventory/ListingContent.tsx:38` stores failed URLs in component state. Both the hero (`:57`) and thumbnails (`:103`) add URLs to that list. The gallery filters them out at `:41`, which also removes them from the full-screen viewer's photo list.

There is no retry, original-image fallback, or reset after successful metadata refresh for the same mounted listing. A thumbnail error can remove the matching hero. This turns HTTP failures into the immediate shrinking/disappearing gallery the user sees.

### 3. Workspace metadata and image authentication use different paths

Authenticated listing requests forward tenant and user identity (`worker/index.ts:3978`). Image requests instead go straight to Inventory (`src/utils/media.ts:19`), where the Workspace login cookie is not an Inventory login. This makes private or invitation-only Workspace photos depend on a separate Inventory session or previously cached image bytes.

The existing Workspace `/api/media/*` proxy is also incomplete: `worker/index.ts:1252` forwards the internal secret but omits tenant/user identity. Inventory consequently constructs an empty tenant and rejects private media. Changing only the image hostname to Workspace would not resolve this path.

Local real-handler reproduction: private listing metadata 200; bare image 404; image with authorized tenant/user 200; proxy-style secret without tenant 404; invitation image without token 404; with valid invitation token 200.

### 4. Media reads require write access

Inventory ends `canReadMedia` with `checkWriteAccess` (`listing-input/src/index.ts:2408`). Listing details allow same-tenant reads (`:1048`), while media requires broker/admin, ownership, or a matching listing-agent email (`:286`).

Local reproduction: another salesperson in the same tenant receives listing metadata 200 but photo 404, even when identity is supplied. This is an additional Workspace defect; it is not needed to explain the anonymous guest failure.

### 5. Public feed eligibility differs from media eligibility

The external feed (`listing-input/src/index.ts:887`) does not apply the complete `isPublicMediaListing` rule and includes all image media (`:899`) without excluding raw or password-protected items. The media handler rejects those items for anonymous requests (`:2417`). The Workspace public detail fetch explicitly uses `status=all`.

Local real-handler reproductions: an approved public Hold listing is included in the external feed but its photo returns 404; raw and password-protected photos are likewise included but return 404. Expired-agreement checks can also differ for statuses that retain their market status. These are separate conditional failures, not assertions about the supplied listing's media categories.

## Related floor-plan and performance regressions

- **PDF floor plans disappear from the public projection.** Inventory accepts PDF floor plans, but its external feed keeps only `image/*`. Workspace's `listingPhotos` likewise filters out PDFs, and the public page has no floor-plan document viewer. A local fixture containing an uploaded PDF produced zero media in the external feed. Image floor plans lose their `role` in the external mapping and Workspace DTO (`worker/index.ts:658`), so they are presented as ordinary gallery photos.
- **Workspace does not use the new image sizing endpoint.** Its hero, thumbnails, cards, and viewer use plain URLs without `w` or responsive variants. `listing-input/src/media-delivery.ts:47` returns originals when width is absent. Those responses now use `private, no-store`, so Workspace bypasses derivative caching while repeatedly requesting originals. This is a speed/integration defect, not the cause of the observed 404s. Authorization fails before transformation runs.
- **Old cache behavior concealed the transition.** The Inventory diff replaces `public, max-age=31536000` media responses with access checks and `private, no-store`. Previously cached copies can remain visible until a new request is necessary. Clearing cache exposes the broken authorization path; clearing cache cannot repair it.

## Recommended repair order

1. Deliver guest media through an endpoint that validates the current share alias and asset membership, and delivers Workspace media using the authenticated user's tenant and read permission. Preserve publication and invitation revocation.
2. Separate media read permission from listing edit permission.
3. Add recoverable gallery error handling instead of permanently removing URLs after one failure.
4. Align public feed and media eligibility, and carry floor-plan role/type/dimensions through every projection.
5. Apply bounded responsive image variants to Workspace and previews; keep PDF/original downloads explicit.
6. Add end-to-end coverage with a fresh guest session. The current suite passes without catching this cross-service failure; Inventory's test-mode middleware also injects an admin identity for media routes, which can conceal missing browser authentication in route tests.

## Verification and limits

- Supplied production link: 34 of 34 anonymous photo URLs returned 404; fresh guest browser showed the empty gallery.
- Temporary local probes called the real Inventory handler with synthetic D1/R2 fixtures and exercised the actual gallery error handlers. These isolate code behavior; they do not inspect production database rows or R2 object existence.
- Workspace: 107 test files / 861 tests passed; typecheck and production build passed. The initial sandbox run could not bind its HTTP test server; the permitted rerun passed.
- Inventory: media-delivery and route suites passed, 41 tests.
- The user reports all listings/devices. The exact production counts above apply to the supplied listing; other conditional causes were reproduced locally, not established on every production record.
