# Neighborhood-first listing addresses

The shared Workspace/public listing heading previously displayed City directly. Both saved records matching 5943 58th Avenue have `city: New York`, `mlsAreaMinor: Maspeth`, and Maspeth as an explicit locality segment in their saved full address. The display correction reuses that information without changing the municipality or Property identity.

Inventory now owns an optional Neighborhood field in Location & Legal. Existing GeoSearch enrichment fills it from the provider's neighborhood value. Old GeoSearch records recover it from MLS Area Minor only when that exact value also occurs as a comma-separated locality in the saved full address. No neighborhood is guessed from a ZIP code or arbitrary MLS district. An explicit override wins; clearing the field displays City and disables legacy recovery.

The normalized field reaches regular and paginated Workspace listings, public/invite listing responses, the external public feed, and connected tour presentations. A shared Workspace formatter uses Neighborhood, then City, followed by state and ZIP. It covers listing headings, directory cards, email copy, printable flyers and public link preview descriptions. Canonical City remains available for property identity, map lookup and open-house matching. Linked tour public reads also receive the current display locality, so an existing published tour need not be recreated for this correction.

Verification: a regression test reproduced the exact old `New York, NY 11378` heading before the fix and now renders `Maspeth, NY 11378`. Additional tests cover city fallback, source validation/public field inclusion, both legacy address shapes, arbitrary district rejection, explicit clearing, Inventory API projection and current locality on existing tour snapshots. Workspace: 107 suites / 861 tests; Inventory: 27 suites / 184 tests. Typechecks and production builds pass for Workspace, Inventory and tours. Whitespace checks pass. No database migration or new dependency is needed, and no listing record is rewritten solely for the display compatibility change.

Deployed November 12, 2026:

- Inventory: `bd3bd1e6-9844-4593-9168-0b09cda84816` (previous `a69c9d80-a86f-4581-a801-772336b193ca`).
- Workspace: `60c40602-c0c1-4bbf-ada0-c0da807dd0d5` (previous `c6c1ed04-12d8-4d78-8c8c-040d9dff32f8`).
- Property tours: `8c3e59f1-2c50-4dca-8717-9ccc23827192`.

Production read-only checks passed for both existing listing-agent and shared-agent links on the current 5943 record: HTTP 200, `city: New York`, `neighborhood: Maspeth`, and Maspeth present in the page HTML. These checks reused the existing links and did not create a publication, change its audience, or modify a listing record.

The live browser heading was also checked and rendered `5943 58th Avenue` followed by `Maspeth, NY 11378`.
