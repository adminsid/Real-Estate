# Listing photo delivery release — November 13, 2026

Restores listing photos for anonymous share-link visitors and authenticated Workspace users. Inventory still owns the assets and makes the final access decision before reading an original or a cached derivative.

## Changes

- Listing responses and public HTML boot data return absolute URLs on the page's own host. Existing clients can consume these URLs without relying on an Inventory browser session.
- Guest media requests carry the share alias. The gateway looks up its tenant/listing and forwards the current stored invitation capability to Inventory. It does not forward viewer cookies or administrator identity on shared requests, so revocation remains effective.
- Workspace media requests verify the current user and Listings read permission, then forward tenant/user identity to Inventory. Edited, unprotected media uses tenant read access; raw/password-protected assets retain write access requirements.
- Public feed eligibility matches anonymous media eligibility and excludes raw/password-protected media. PDF floor plans and image floor-plan roles survive projection. Floor plans have their own section and cannot become fallback photo heroes.
- The gallery preserves its photo list after errors, falls back from a derivative to its original, and offers Retry photos. Hero/gallery/viewer images request bounded width variants, retaining the share authorization.
- The proxy streams bodies, preserves private/no-store responses, and uses Workers-supported manual redirect handling. Unexpected upstream redirects are denied without forwarding credentials or exposing the redirect destination.

## Production deployments

- Inventory `listing-input`: `c73ef5b3-936b-4657-abf3-5a068107c1eb`.
- Workspace `re-workspace`: `fdf62a9f-1104-4447-a4d7-84dce68bb4e5`.
- Frontend release: `9dc2a2fe-a1ee-4da9-9cf7-1ba1c53bd81c`.
- The Workspace deployment covers `workspace.primeamericany.com`, `app.primeamericarealestate.com`, and `prime.searchtolive.com`. All three live `/api/app-release` responses matched the built release.
- Existing release polling and service-worker updating deliver the frontend to active Workspace sessions while respecting edits/uploads. Previous assets are retained for 24 hours. Listing refreshes also deliver corrected media URLs to already-open clients. No listing-by-listing data migration or browser cache purge is required.

## Verification

- Workspace: 110 suites / 875 tests passed; `npm run typecheck` and `npm run build` passed.
- Inventory: 27 suites / 186 tests passed; typecheck and build passed.
- Regression cases cover same-tenant reader access, cross-tenant denial, protected raw media, invitation routing/revocation, unknown/foreign-host aliases, disabled presenting agents, rejected redirects, floor-plan-only listings, and gallery retry without photo removal.
- Original supplied guest preview: all 34 unique image URLs now return HTTP 200 with image content, compared with 34 HTTP 404 responses before the fix. The guest gallery and photo viewer render; navigating to the second photo also loads successfully.
- An authorized 640px hero derivative returned HTTP 200, `image/webp`, 120,392 bytes, and `private, no-store`.
- Invalid share aliases and unshared invitation-only image requests still return HTTP 404.
- All 18 signed-in Workspace listing-card images loaded successfully in the browser, with zero failed images. Release detection, the update banner, and an automatic page refresh were also observed.

The first Workspace smoke test caught unsupported `redirect: 'error'` behavior in the Workers runtime. It was corrected to manual redirect handling, covered by a regression test, fully revalidated, and redeployed before the final successful checks above. The prior diagnosis remains in `docs/inventory-photo-disappearance-diagnosis-2026-11-13.md` as the pre-fix record.

## Agent portrait follow-up

Siddhartha Lama's portrait file was available (HTTP 200), but listing branding returned `listingAgent: null`: the listing's historical license snapshot differed from the current Workspace profile. Credential verification was incorrectly being used to suppress the entire presentation profile.

Listing presentation now matches an unambiguous active same-tenant profile by matching name and email when both are present. Credential validation for assignments stays strict, and no saved license or listing facts are changed. Conflicting names/emails, inactive users, and foreign-tenant profiles remain excluded. Profiles without an uploaded avatar still have no portrait.

- Workspace follow-up version: `17b11b04-09cd-4e0b-8af9-e10f1e0ae714`.
- Frontend release: `6bf2c7e7-2746-4783-be91-4ed65d4a1e49`.
- 877 tests, typecheck, and production build passed; independent review approved the identity checks.
- The 4043 69 Street guest listing now returns Siddhartha's canonical profile and an HTTP 200 `image/png` portrait on all three production hostnames. The guest browser confirmed the portrait loaded and was visible.
