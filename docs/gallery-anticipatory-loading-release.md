# Anticipatory listing galleries

The gallery prepares images before a visitor opens the full-screen viewer, reuses decoded image elements, and preserves the currently displayed frame until a requested photo is ready.

## Loading policy

- The hero remains the first high-priority image. Its server-rendered preload now matches the displayed 1280px derivative, including share authorization.
- After the hero loads, a 250ms grace period starts preparation of the current photo and the next two viewer photos. Hover, keyboard focus, and pointer/touch intent start preparation immediately.
- Viewer widths follow viewport width and pixel density, bounded to 640/960/1280/1920 presets. Small cards and viewer thumbnails use small derivatives.
- Two preparation requests can run concurrently. Explicit navigation has priority over queued speculation. Stale queued navigation and stale hover work are discarded.
- During browsing, the scheduler favors the current direction, retaining nearby decoded images. Hovering a distant thumbnail primes only that image and does not displace the main browsing neighborhood unnecessarily.
- The per-listing cache retains at most six decoded frames within a 48MiB decoded-pixel budget. The selected/transitioning image is allowed to exceed that budget when needed to show it; speculative frames have no such exemption. Queued requests do not count as decoded frames.
- Hidden tabs, data saver, and reported 2G connections suppress speculative work. Explicit requests still work when these hints are absent or speculation is disabled.

## Smooth display and access

The viewer inserts the already-decoded `HTMLImageElement` itself, rather than starting a new image request after prefetch. This matters for the private `no-store` responses used by listing media. React owns the stage container and leaves its image children to the viewer's layout effect.

The displayed photo stays in place during cold requests. A sequence guard prevents a slower earlier selection from replacing a later one. Errors retain the current frame and offer Retry, with one original-image fallback for an explicitly requested derivative.

This cache lives only in the mounted listing. It is cleared on unmount, does not persist private media in local storage or a service worker, and does not change server access checks. Existing listing refresh/revocation behavior is retained. Viewer navigation has separate state from the main-page hero, preventing background hero downloads while browsing the modal.

## Verification

- 111 Workspace suites / 888 tests passed; typecheck and production build passed.
- Scheduler regression tests cover request deduplication, priority, stale navigation, byte/count budgets, rapid thumbnail hovering, cleanup/Strict Mode reuse, and data-saving behavior.
- Independent review found and verified fixes for speculative-frame byte-budget overflow and counting queued requests as decoded frames.
- A local production-build preview used the affected real guest listing and actual authorized image delivery. With prepared images, click-to-decoded-element insertion measured 7.6ms for opening and 2.5ms for the next photo in the final local run. These are individual local measurements, not field percentiles or a guarantee for every device/network.
- A controlled four-second cold-image delay preserved the previous fully decoded photo while the next request was pending.
- Local test instrumentation and temporary debug logs are excluded from application source and production assets.

## Production rollout

- Workspace Worker version: `426692f0-07e0-423e-82e9-9d64405fd0d2`.
- Frontend release: `d46c86ce-4305-4f00-bf26-bb2f258fd408`.
- All three production domains returned the matching release from `/api/app-release`: `workspace.primeamericany.com`, `app.primeamericarealestate.com`, and `prime.searchtolive.com`.
- Authorized image delivery returned 200; invalid share aliases and unshared private images remained denied with 404.
- Verified the affected guest preview with the current frontend bundle: opening the viewer and advancing to photo 2 both showed complete images with nonzero natural width and `aria-busy="false"` immediately after the interactions.
- The test browser initially retained the previous frontend through its existing service worker. A normal page reload activated the deployed bundle. Existing open sessions use the application's release updater; users can reload once to activate it immediately.
