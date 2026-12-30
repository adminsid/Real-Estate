# 027: Standalone public Search and Workspace-owned Connect inputs

Status: Accepted, December 3, 2026. Supersedes ADR 026’s shared navigation/origin direction.

The client asked to restore Search’s independent design, use Workspace as the professional’s main surface, and permit public browsing on search.primeamericany.com. Connect remains the invited client’s private relationship portal at connect.primeamericany.com. Search links and legacy Connect search/listing URLs open the actual public Search site while preserving filters and listing identity. No iframe or injected Connect navigation is used on public Search.

Search can recognize an existing Connect client through narrowly scoped credentialed CORS APIs. The Connect cookie remains host-only; sign-in stays invitation based. Anonymous browsing does not create a CRM person or representation. Account saves are private until explicitly shared. Authentication and professional management endpoints are excluded from cross-origin writes.

Workspace owns the canonical CRM contact. A client may edit their name, phone, and address with conflict detection; their verified sign-in email and professional assignments remain protected. Client offer details enter an assigned-agent review queue and may prefill the existing Deal’s Offers form. They do not create a transaction or accept an offer. Unconfirmed financing, commission, and possession terms require professional input.

Feed posts, likes, and comments are scoped to one client relationship. Only me and Client & agent visibility also control access to the associated discussion. Authorized brokerage supervisors retain their existing scope; read-only supervision cannot write. Hiding an item changes the viewer’s preference, not business state. Saved-search result changes and saved-property price/status changes produce deduplicated feed events after an observed baseline. Initial observations create no fabricated update. Checks are bounded and refreshed while the portal is open; this is not an email-alert or background all-inventory monitoring service.

The original PDF references remain in the authenticated viewer. Broker-approved master templates, client document collection, and e-signing remain deferred until their dependencies are settled.

Navigation clarification, December 3, 2026: Search’s authenticated Connect link is portal navigation. Only explicit signed-out sign-in retains a return URL, and Connect consumes it only after fresh client verification on that page. Existing signed-in sessions must not be redirected back to Search by an old return parameter. See the Search navigation fix release note.
