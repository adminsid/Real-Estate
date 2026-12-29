# Inventory Publishing and content versions

Date: November 5, 2026. Status: deployed and verified in production.

## Delivered behavior

- Publishing contains separate **Content & versions** and **Distribution tracking** views. Content uses the existing Inventory field, color, spacing and button styles, without a second enclosing card.
- Original and destination/account tabs identify the selected content. A More versions selector accommodates additional accounts. Fields identify inherited versus customized values, with reset actions for overrides.
- Photos show selection, numbered order and cover state. Drag ordering and accessible earlier/later buttons customize a destination independently. The preview includes the full selected sequence. Moving the cover to first is explicit; choosing a cover does not silently reorder the package.
- **Download package** produces `caption.txt` and actual selected photo bytes under `photos/001_name.ext`, `002_name.ext`, etc. Original uses Media order; each destination uses its saved selection/order. JSON is retained under **More → Export data (JSON)**.
- Downloads validate the saved version/source and photo availability before starting. The Worker streams ZIP entries from one R2 object at a time, and the browser download manager streams to disk and owns transfer progress/cancellation. Neither the Worker nor the page buffers the whole photo archive. Missing photos are reported rather than skipped.
- The selected destination version's More menu offers **Rename**, **Duplicate**, and **Delete**. Duplication copies content overrides and photo choices into a new draft; it does not copy publication tracking.
- Delete confirmation names the platform/account and explains the scope. Deletion removes only that destination version and its snapshot. Original, the listing, listing photos and external posts are retained. The UI returns to Original after deletion.
- All mutations retain tenant/listing authorization, same-origin checks and optimistic revision checks. Original cannot be deleted through the API.

## Implementation

Inventory owns these changes in `listing-input`: the Publishing markup/styles, browser content-version controller and its action/view/download modules, content-version routes and schemas, and the streamed ZIP helper. `fflate` 0.8.3 supplies streaming ZIP framing; the existing JSZip implementation remains available for other Media downloads and archive verification.

No new service/account connection, infrastructure binding or database migration is needed. No production listing or version records are created or removed by deployment.

## Verification

- `npm test`: 23 files, **155 tests passed**.
- `npm run typecheck`: passed for Worker and browser code.
- `npm run build`: passed.
- Route tests exercise rename/duplicate/delete revision guards, preserved photos/listings, actual ordered ZIP bytes, Original Media order, native GET/preflight, missing-photo errors and tenant isolation.
- Stream tests exercise sequential reads, cancellation, valid ZIP output and safe numbered filenames. Client tests verify preflight failures block navigation and archive bytes are not buffered in the page.
- The final mobile confirmation was checked to be centered and fully within the viewport.
- `scripts/verify-content-versions-browser.mjs` uses only a disposable local database/R2 bucket. It exercises destination caption/selection/order/cover/preview, actual ZIP download and contents, rename/duplicate/delete/cancel, protected Original/Media, distribution navigation, overflow accounts, keyboard tab navigation, on-screen mobile actions/delete confirmation and a 390px layout.
- `scripts/verify-inventory-browser.mjs` passed the two-editor collaboration, concurrent text convergence, scalar-conflict, reconnect, destination persistence/reset and dashboard regression checks.
- Independent review's initial browser-memory finding was resolved by native streaming downloads. Follow-up review found no release blockers.

Local screenshots and synthetic listings are acceptance fixtures, not production data. Production verification is read-only.

## Deployment

Pre-release Inventory version: `82a08f97-9e4a-4c13-8818-8f7c58dec529`.

Deployed Inventory version: `be8a0e33-20a0-4f58-9527-632d5828777c`.

Production smoke checks: the served `/inventory-extras.js` matches the release bundle byte for byte (HTTP 200); an unauthenticated request for a private package is redirected to authentication (HTTP 302). No production records were written for verification.
