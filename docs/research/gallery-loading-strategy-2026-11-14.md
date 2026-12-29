# Listing gallery loading strategy — November 14, 2026

There is no universal best named gallery-loading algorithm. For this application, the recommended design is **hero-first responsive delivery, lazy thumbnails, and a small direction-aware prefetch window with decode-before-swap**. This is an engineering recommendation assembled from current browser guidance, not a benchmark claim or an implementation change.

## Browser-supported foundations

1. **Discover the initial hero early.** The main photo should be in initial HTML, or have an early preload when React delays discovery. Do not lazy-load the likely Largest Contentful Paint image; give that image high fetch priority and keep other images at normal/default priority. The official good-LCP target is 2.5 seconds or less at the 75th percentile. [web.dev LCP guidance](https://web.dev/articles/optimize-lcp).
2. **Let the browser choose a suitable image size.** Supply width-descriptor `srcset` plus an accurate `sizes` expression for the actual layout. Keep a bounded width ladder, such as the existing 320/640/960/1280/1920/2560 presets. Reserve the display area through correct dimensions or CSS aspect ratio. [Responsive images](https://web.dev/articles/serve-responsive-images), [Cloudflare responsive-image guidance](https://developers.cloudflare.com/images/optimization/make-responsive-images/), [native image lazy loading](https://web.dev/articles/browser-level-image-lazy-loading).
3. **Match the preload to the image.** A responsive hero preload should use matching `imagesrcset` and `imagesizes`, authorization parameters, and request settings. Preloading an original and rendering a different derivative can download both. [Responsive-image preloading](https://web.dev/articles/preload-responsive-images).
4. **Lazy-load offscreen images.** Native `loading="lazy"` is the default starting point for below-the-fold gallery images and thumbnails. Browser heuristics decide how early to fetch. A custom observer is justified when the product needs explicit carousel scheduling, rather than as a universal replacement for native loading. [Browser lazy-loading guidance](https://web.dev/articles/browser-level-image-lazy-loading).
5. **Decode before replacing a displayed slide.** `HTMLImageElement.decode()` resolves when an image is ready to render. Keep the current photo visible while a requested slide loads/decodes, then commit only if it is still the latest requested slide; a slower earlier request must not overwrite a newer navigation. [MDN decode reference](https://developer.mozilla.org/en-US/docs/Web/API/HTMLImageElement/decode).

## Proposed gallery scheduler

These parameters are starting values to measure, not browser requirements:

- On page entry, fetch the hero and visible small thumbnails. Avoid fetching every full-resolution gallery photo.
- After the current photo is displayed, warm **one next photo in the last navigation direction**, at low speculative priority. When conditions permit, warm the opposite neighbor too. Start with **one or two speculative requests in flight**, not a fixed global network connection limit.
- On explicit navigation, promote the requested photo above speculative work. Dedupe by asset version, derivative size, and negotiated format; maintain a small nearby decoded-image window to bound memory.
- Disable or reduce speculation when `saveData` is available and true, and avoid new speculation while the tab is hidden. The Network Information API has limited browser availability, so its absence must not block normal gallery loading. [MDN saveData](https://developer.mozilla.org/en-US/docs/Web/API/NetworkInformation/saveData).
- On failure, retain the existing photo, show a recoverable error, try an approved fallback once, and offer retry. Do not remove a source asset because one request failed. Avoid retry storms or speculative requests continuing indefinitely after navigation.

## Cloudflare delivery and access

Use private R2 originals and bounded image derivatives. Negotiate supported image formats; compare WebP/AVIF output size and cold-transform latency on representative property photos instead of assuming one codec is always best. Cloudflare's Images binding supports stream input and explicit output formats. [Images Workers binding](https://developers.cloudflare.com/images/optimization/binding/).

Cache immutable derivative bytes internally by source key/version, width, format, and role. For revocable listing media, run current publication/invitation/user checks **before** returning cached bytes. Keep final private/invitation responses `private, no-store`; do not place them in a cache that answers before authorization. This ordering is this application's security requirement, not a claim that every public website needs identical caching. The Cache API is programmable and local to the handling data center. [Cloudflare Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/).

For PDFs and image floor plans, preserve boundaries and text, use contain/uncropped presentation, and retain explicit original/PDF access. Their quality targets differ from photographic thumbnails.

## Verified gaps in the current implementation

Inspected source, not a fresh performance trace:

- `ListingImage.tsx` requests one fixed width per context (1280 default, 320 thumbnail, 1920 viewer); it does not emit `srcset`/`sizes`. Its `width` prop chooses a derivative and is not an intrinsic HTML width attribute. The hero already reserves space with CSS aspect ratio.
- `worker/index.ts` preloads the original hero URL, while `ListingImage` appends `w=1280` for display. Unifying this source selection is the first low-complexity improvement.
- `ListingPhotoViewer.tsx` prefetches only the next photo, regardless of navigation direction or data-saving preference. It immediately swaps a keyed image rather than retaining the previous decoded frame.
- The viewer thumbnail strip still renders original URLs. `MLS.tsx` table/card images also use ordinary original `img` sources; they should use small display variants.
- Inventory already negotiates AVIF/WebP/JPEG, has bounded presets, and internally caches derivatives. The gateway already preserves share authorization, forwards `Accept`, and keeps final media responses private/no-store. Preserve those properties.

Measure mobile LCP, transferred bytes, cold versus warm derivative latency, time from navigation to decoded frame, and failed/retried requests before choosing larger prefetch windows or more aggressive compression. No app code was modified or deployed for this research.
