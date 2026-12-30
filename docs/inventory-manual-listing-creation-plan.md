# Manual listing creation: investigation and fix plan

Status: implemented and deployed, November 4, 2026. Inventory and Workspace now support manual draft creation without public-record lookup. Deployment and verification details are recorded below.

## Required behavior

A user can type an address, select a property type, and create a draft without consulting public records, selecting a suggested address, or obtaining a parcel number or coordinates. Missing price, public data, city, and ZIP should not make otherwise valid draft creation depend on a lookup. Existing permissions, field validation, and later completeness/publication requirements remain applicable.

The recommended design is manual creation by default. Remove automatic autocomplete/public-record calls from the creation flow; keep lookup as an explicit, optional action after the draft exists in the listing editor. Lookup failure is informational and never means that the user's property address is invalid.

## Evidence from the pre-fix code

The problem is broader than a single mandatory-address rule. The current API already creates a draft from a typed address with no lookup result.

Two temporary, deterministic probes ran the actual generated client functions and the actual Inventory Hono creation handler, using synthetic inputs and a mock database. They made no production writes and required no external address service.

Commands:

- `node /tmp/inventory-address-probe.cjs` — payload/API contract probe.
- `node /tmp/inventory-modal-probe.cjs` — actual native modal event handlers through submission and API validation.

Confirmed observations:

| Case | Pre-fix result | Meaning |
| --- | --- | --- |
| Manual address, no selected suggestion | 201 Created | Server does not require a public-record match. Typing still starts automatic autocomplete today. |
| Selected suggestion without coordinates | 400; `data.latitude`, `data.longitude` | Client emits empty strings for optional numeric coordinates. |
| Workspace draft with blank optional asking price | 400; `data.listPrice` | React modal sends `null` while the schema expects a number or omission. |
| Workspace draft with a price supplied | 201, but no `data.fullAddress` | Client sends `streetAddress`, which is not the schema's canonical address field and is stripped. |
| Workspace/Operations multi-family type | 400; `propertyType`, `data.propertyType` | Clients send `Residential Income`; Inventory expects `Residential Multi 2-4`. |
| Native suggestion with parcel; lookup fails with 404 | 201 after fallback | A failed lookup is caught, but creation still waits for that failure. |
| Native suggestion with parcel; lookup stays pending | No creation POST | Lookup is in the critical path and has no explicit timeout. |
| Long address used as listing name | 201 in the probe | Existing name normalization already handles this tested case; do not label it as another confirmed defect. |

The modal calls `/api/pluto/:parcel` and expects `body.record`. The implemented endpoint is `/api/address/pluto?bbl=...` and returns `body.data`. The existing editor uses that implemented contract correctly. Fixing only this URL would leave the unwanted dependency on lookup during creation.

The payload probe also verified that an explicitly invalid `yearBuilt: 0` is rejected. This is a negative control for numeric validation, not evidence that the API should accept invalid years. Optional imported data must be validated before applying it.

The user's exact address and production request were not supplied. The investigation reproduces concrete failure paths that produce the reported generic invalid-payload error; it does not claim that every no-match address fails.

## Affected and related locations

There are four active creation surfaces backed by three UI implementations.

| Surface / entry point | Source | Impact / planned work |
| --- | --- | --- |
| Inventory Admin dashboard, New Listing | `listing-input/src/form.ts:1816`, `:1928`; `src/client.ts:1512` | Shared native modal: automatic suggestions, malformed optional coordinate values, and lookup-before-submit. Make creation manual and immediate. |
| Inventory Admin `/add-listing` page | `listing-input/src/form.ts:1933`; `src/index.ts:1462` | Reuses the exact same native modal and handler; covered by the same fix and a separate route-level check. |
| Workspace `/inventory/mls`, New listing | `real-estate/src/pages/inventory/MLS.tsx:448`; `src/components/inventory/ListingDraftModal.tsx:90` | Separate React modal. No public lookup here; fix blank price, canonical address field, and property types. |
| Operations project → Linked workspace records → Listing → Create | `real-estate/src/pages/operations/ProjectTools.tsx:804`; `WorkspaceRecordPicker.tsx:90` | Separate inline creation form. No public lookup; fix address/property-type payloads and align draft minimum requirements instead of independently requiring city/ZIP. |
| Global command palette → Create Listing Draft | `real-estate/src/components/layout/CommandPalette.tsx:120` | Currently navigates to `/inventory?action=add-listing`; Inventory overview has no handler to open the modal. Route to the intended creation surface and handle the action once. |
| Dashboard → Add Listing | `real-estate/src/pages/dashboard/Dashboard.tsx:863` | Currently links to the Inventory overview rather than opening creation. Align with the intended creation entry point. |
| Workspace Inventory Admin launcher / SSO | `real-estate/src/components/AppIframeShell.tsx:24` | Opens the native Inventory app; not a fourth modal implementation. Validate that navigation reaches the corrected native flow. |
| Existing Inventory listing editor → address suggestions / Apply Address | `listing-input/src/client.ts:244`, `:2090` | Related optional lookup path, not a creation modal. Keep explicit lookup, guard partial/invalid imported values, and preserve typed data on failure. Use lookup feedback separately from save errors. |
| Shared creation API | `listing-input/src/index.ts:655`, `:954`, `:1707`; `src/validation.ts:323` | Both POST `/api/listings` and legacy POST `/api/projects` call the same handler. Normalize recognized legacy address/type aliases and missing optional values before strict validation. |
| Workspace listings proxy | `real-estate/worker/index.ts:3872` | Forwards these create requests to Inventory. Test that validation details/status and successful responses survive forwarding; no address-lookup gate is present here. |
| Optional lookup endpoints | `listing-input/src/index.ts:1589`, `:1603`, `:1622` | Autocomplete, enrich, and PLUTO endpoints. Retain manual fallback and bound optional lookup requests; they are not prerequisites for creating a draft. |

Checked the five available repositories: real-estate, listing-input, open-house, branding hub, and prime_america_key_center_site. No additional live listing-creation modal was found in Open House, Brand Hub, or the corporate site. Open House reads existing Inventory listings. The Director `push-inventory` route writes separate `director_drafts`, not canonical Inventory listings. `listing-input/New reference redesign` contains a static reference prototype, not an additional deployed creation route. These do not need the creation-modal fix.

## Implementation sequence

1. **Make native draft creation independent of lookup.** Remove automatic address-service calls and the PLUTO wait from the shared New Listing handler. Submit the typed `fullAddress`, property type, and listing name directly. Give users clear helper text that they can add details later. Keep one in-flight create request and preserve typed values when creation genuinely fails.
2. **Align the three UI payloads.** Use `fullAddress`; omit an unset price or coordinate rather than sending `null`, empty strings, or invented zeros. Use Inventory's canonical property types, including condo/co-op and multi-family classifications. Show the same draft minimums across the native modal, Workspace modal, and Operations creator.
3. **Harden the shared creation boundary.** Add create-specific normalization for recognized legacy `streetAddress` and property-type aliases and absent optional numeric fields. Preserve meaningful zero values where valid and reject genuinely malformed nonempty values. Do not weaken all numeric schemas or reinterpret arbitrary text as valid data. Preserve tenant/role checks and address-based canonical Property identity, which already works without a parcel lookup.
4. **Keep enrichment optional after creation.** Use the existing editor's lookup endpoint/response contract. Add a finite timeout and ignore stale lookup responses. Apply only supported, valid fields, and do not overwrite manual edits. A no-match/timeout message should say users can continue manually rather than labeling the address invalid.
5. **Fix creation entry points and feedback.** Route command-palette and dashboard actions to the intended creation UI, with query/action handling that opens once. Expose field-level API validation issues in the three creation UIs rather than showing only `Invalid project payload`. Preserve actual authorization and service errors.
6. **Verify and release both owning apps.** Convert the temporary probes into regression tests at the actual payload/modal/API boundaries, then exercise all four creation surfaces. Run required test/typecheck/build commands in Inventory and Workspace. Deploy Inventory first with compatible boundary handling, then Workspace's corrected payloads and entry points. No database schema migration is expected.

## Acceptance checks

- A manually typed address absent from public records creates exactly one draft.
- Block all address/autocomplete/public-record network requests: creation still succeeds, and manual creation makes none of these requests.
- Empty optional price/coordinates and missing parcel ID do not cause an invalid-payload error.
- Saved manual address survives reload and participates in address-based Property identity.
- Every canonical property type works; recognized legacy clients are normalized consistently.
- Existing editor lookup handles no match, timeout, partial records, invalid imported numbers, and stale responses without losing manual edits.
- Actual invalid user-entered price/coordinates/name still produce useful field errors.
- Repeated clicks do not submit duplicate creates; a failed create preserves the form and supports retry.
- Workspace proxy preserves successful creation and field-validation responses.
- Inventory dashboard modal, `/add-listing`, Workspace Listings modal, Operations inline creation, global shortcut, and dashboard entry all receive browser coverage.

## Implementation and release

Implemented the six steps above in both owning applications. Native New Listing creation no longer requests autocomplete or PLUTO. Workspace and Operations use a shared canonical draft payload and field-error formatter. API creation compatibility handles recognized legacy aliases and absent optional numbers without relaxing validation of entered values. Saved-editor lookup has finite timeouts, stale-response guards, schema-checked imported data, separate informational feedback, and preserves manual entries and zero values. Dashboard/command-palette shortcuts target the Listings creation action; legacy Inventory creation links redirect there.

Browser QA also found that the native modal footer could be clipped on short screens. The New Listing panel now scrolls its body while keeping its actions reachable; the change is scoped to that modal.

### Verification

- Inventory: `npm test` — 22 suites, **147 tests passed**; `npm run typecheck` and `npm run build` passed.
- Workspace: `npm test` — 103 suites, **820 tests passed**; `npm run typecheck` and `npm run build` passed. The HTTP test suite required local-server access outside the sandbox; the complete rerun passed.
- Regression coverage includes actual native modal event handlers, both creation API aliases, sparse numeric handling, canonical/manual address round-trip and Property identity, recognized property-type aliases, valid zeros, rejection of malformed values, schema filtering of imported public data, lookup failures/stale results, shared React payloads, and Workspace proxy success/validation responses.
- Browser acceptance used the actual native dashboard modal and `/add-listing` page, including a 390 × 844 mobile viewport. Each submitted exactly one create, made zero address-service calls with those services blocked, and retained the saved address after reload.
- Browser acceptance also rendered the actual Workspace ListingDraftModal and Operations WorkspaceRecordPicker components in a local fixture against the local Inventory API. Both created sparse manual drafts with blank optional fields and canonical multi-family/co-op types; no address-service requests occurred. This fixture isolates the components; it is not a signed-in production session or a full Operations project save.
- Shortcut routing and one-time action consumption were reviewed in the owning components and verified in the deployed bundles. Full signed-in browser navigation from those shortcuts was not exercised.
- An independent review of the scoped changes found no blocking correctness, security, architecture, or performance issues.
- Production smoke checks confirm the new Inventory bundle and the Workspace release/bundles are served successfully. Production listing records were not created for testing.

### Production versions

| Application | Deployed version | Previous version |
| --- | --- | --- |
| Inventory (`listing-input`) | `82a08f97-9e4a-4c13-8818-8f7c58dec529` | `196bcf1c-7927-445c-800b-ada8171bf51f` |
| Workspace (`re-workspace`) | `5e05818f-d416-4cdb-9455-fd1162cc4c97` | `28429ce7-b623-4ca0-9c2f-a55e311586a0` |

Workspace frontend release: `cf26d7af-a04d-4582-b35d-1c90883467d7`. No database schema migration or rewrite of existing listing records was needed. Temporary browser fixtures and synthetic listing records were local only.

