# ForSale Tours

Prime America Real Estate's property-tour collection and agent studio.

- Public collection: https://forsale.tours
- Agent studio: https://admin.forsale.tours (the root opens `/studio`; older public `/studio` links redirect here)
- Sign in with an existing active Prime America Workspace salesperson, broker, or administrator account. No separate passwords or public account registration.

## Create and publish

1. Choose **New Project**, then expand **Property Info** to add the address, description, asking terms, RESO StandardStatus, and optional MLS number/year built/tax/lot details.
2. Upload photography and PDF floor plans/brochures in **Gallery**. Choose a cover image and add captions. Add a YouTube/Vimeo video and/or Matterport URL in **Video & Virtual Tour**. The studio's **Media** library searches all authorized project uploads and filters by type or sorts by size.
3. Expand section accordions to toggle and reorder content. **Header** controls the page heading, height, action, quick links, and Scrolling/Tabs layout. **Deliverables** provides private project-file downloads; **Media Player** opens a saved draft preview.
4. Set the responsible agent and profile picture in **Contact Cards**, with the property URL in the sharing card. Choose a separate photo for the agent profile and property cover. Brokers with Workspace team access can assign the tour to another active Prime America member; that owner can edit and see its inquiries.
5. **Save draft** preserves private edits. **Preview** saves and opens an authenticated draft preview. **Publish tour** copies the complete draft into the live snapshot.
6. Copy branded or unbranded links after publication. The unbranded version hides agent and brokerage details; users must still ensure their media and text meet the destination's requirements.

Publishing requires a title, street address, city, cover photograph, and a responsible contact, even if the contact section is hidden. Disabled gallery/document sections exclude their media from public responses and downloads, except the cover image, which remains visible in the hero. Unpublishing hides the page and its media while preserving the draft. Removing an uploaded asset from a draft does not physically delete its object because a published snapshot may still reference it. Media has `no-store` caching to enforce publication changes promptly.

Inquiries are stored durably, deduplicated by submission ID, and displayed in **Inquiries** for the tour owner and brokerage managers. No email notification, automatic CRM conversion, or confirmed showing appointment is implied. Agents should check the inbox and respond directly. Public inquiry receipt requires explicit property-contact consent.

## Development and verification

Dependencies come from the parent repository's installed packages. Run these from the repository root:

```sh
npm test
npm run typecheck
npm run build
npm --prefix workers/forsale-tours run typecheck
npm --prefix workers/forsale-tours run build
```

Apply only this application's migrations:

```sh
npx wrangler d1 migrations apply forsale-tours --remote --config workers/forsale-tours/wrangler.jsonc
```

Deploy only this Worker, without deploying unrelated Workspace changes:

```sh
npx wrangler deploy --config workers/forsale-tours/wrangler.jsonc
```

Generate types after configuration changes:

```sh
npx wrangler types --config workers/forsale-tours/wrangler.jsonc workers/forsale-tours/worker-configuration.d.ts
```

Local full-stack QA uses a **local-only** Workspace fixture and local D1/R2 storage:

```sh
npx wrangler d1 migrations apply forsale-tours --local --config workers/forsale-tours/wrangler.jsonc
npx wrangler dev --config workers/forsale-tours/wrangler.jsonc --config workers/forsale-tours/__tests__/fixtures/wrangler.jsonc --port 8797 --host localhost --compatibility-date 2026-08-08
```

The development-only date override matches the installed local runtime; production keeps its current compatibility date. The fixture accepts local test credentials and must never be deployed. Local records and uploads are never copied into production. Vite's optional development server runs on port 5177 and proxies `/api` to port 8797.

Database: `forsale-tours` (`f356f8a5-8db4-49e8-bd84-99efa95c0866`). R2: `re-workspace-assets`, with every object under `forsale-tours/`. Workspace binding: `re-workspace`. The launch intentionally contains no listings or sample property media.
