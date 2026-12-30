# Connect, standalone Search, and Workspace input release

December 3, 2026. Implements the client’s correction: public Search retains its own design at https://search.primeamericany.com, Connect remains the private client portal, and professionals work primarily in Workspace. Supersedes the native-in-Connect Search navigation described in the preceding release. See ADR 027.

## Delivered

- Connect Search links and legacy result/listing routes redirect to the real Search hostname. Saved searches resume with canonical account filters. Public Search allows anonymous browsing and preserves its existing search, map, listing, and attribution design. Preview Search remains behind Cloudflare Access.
- Existing Connect clients are recognized by explicitly allowlisted, credentialed account APIs. Search saves properties/searches to their account and offers private notes and explicit property sharing. Host-only Connect cookies remain unchanged; public browsing does not create a person, invitation, representation, or transaction.
- Connect My details edits first/last name, phone, and address on the existing Workspace CRM contact. Optimistic conflict detection prevents overwriting concurrent edits. Verified sign-in email and professional assignments remain protected. Successful edits have a synced input record.
- Client-proposed offer details enter an assigned-professional review queue. Workspace CRM exposes Client inputs and Shared feed on an active Connect contact. The existing Deal Offers tab can prefill proposed purchaser, property, and price; the modal shows client notes and requires professional review of unconfirmed terms. Reviewed proposals remain available for prefill. No offer acceptance or transaction is inferred from client input.
- Client and professional feed posts support Only me or Client & agent visibility. Source sharing controls access to the discussion as well. Likes, comments, and hiding are durable, scoped to one client relationship, and idempotent where appropriate. Other clients and unassigned professionals cannot read private content. Existing read-only supervision cannot write.
- Saved-search result snapshots and saved-property price/status/availability snapshots produce deduplicated change cards after the initial baseline. Current foreground checks inspect up to three searches and eight recent saved/shared properties; events are not a background all-inventory/email-alert service. Passive refresh does not prolong sessions or mark messages read.
- Original reference PDFs remain available in the authenticated viewer. Broker-approved master forms, client document uploads, and e-signing are still deferred.

## Validation

Workspace: 116 test files / 941 tests passed, explicit typecheck passed, full production build passed, Wrangler production dry run passed. Search worktree: 91 files / 710 tests passed, Workspace and both Search typechecks passed, production Search build passed, both Search Wrangler dry runs passed. Tests cover tenant/assignment boundaries, private discussion withdrawal, idempotent comments/likes, canonical contact updates and conflicts, reviewed offer retrieval, deduplicated saved-property changes, persistent hiding, and cross-origin account API restrictions.

Synthetic browser verification exercised posts, private visibility, likes, comments, canonical contact saves, offer-review submission, standalone Search session recognition, account search/property saves, and return to Connect. The 390px Home had no horizontal overflow. No production client messages, posts, comments, emails, contact edits, or offer proposals were created during verification.

Live browser checks reused the approved disposable Connect Pilot Test client and Siddhartha Lama’s authorized Workspace session. Public Search recognized the client, retained its standalone layout, and returned Saved to Connect. Workspace CRM showed Client inputs and Shared feed; shared property and existing messages loaded from the client relationship. Existing production conversations were read only. The sole deliberate live account write was saving the pilot’s NYC search through the normal Search interface.

Anonymous HTTP checks: public Search Home and supported Search API query 200; legacy Connect Search redirects 302 to production Search and removes legacy embed flags; private feed, inputs, and engagement APIs 401; Workspace 200; preview Search redirects to Access. Public Search publication retains its healthy-replica check; the production feed was current and reported no credential failure before release.

## Deployment

Applied only pending additive migration 076_connect_feed_and_client_inputs.sql to re-workspace-db. Existing migrations and data were retained.

Public Search worker prime-property-search: c954ba53-f9b5-4492-afb0-c76cc2628f96.
Integrated Workspace/Connect worker re-workspace: 898c47b1-649c-4180-8ca0-1fbc2f549c3b.
The existing private preview deployment was retained; its named private data/media capability remains available to authenticated Connect.

Rollback of code is compatible with the additive schema; reverting public Search publication and reverting Workspace code are separate operations. Schema/data are not removed by a code rollback.

Final browser verification confirmed the deployed contact form’s corrected two-column desktop layout and padding, then returned to Connect Home with working visibility/like/comment/hide controls. The local synthetic preview server was stopped and temporary verification tabs closed.

## CRM contact tab follow-up

December 3, 2026: Moved Connect from the contact Overview into a dedicated Connect tab beside Overview, Activity, and Related. The tab contains access management, Client inputs, and Shared feed, supports direct links with ?tab=connect, and loads Connect data only while open. Added explicit loading and access-unavailable feedback. No API or permission changes.

Workspace version: 172355cd-4473-4bde-a45b-ab3535bfefb2. All 941 tests, typecheck, production build, and Wrangler dry run passed. Live authorized browser verification confirmed direct opening of the Connect tab, no Connect panel on Overview, and access controls plus Client inputs/Shared feed in the separate wider panel.

December 3, 2026: [The session-isolation follow-up](connect-session-isolation-release.md) fixes the shared client/professional cookie conflict. Current Workspace/Connect version: 31b5f186-a814-4a33-b999-a8b234413e07.
