# CRM workflow and verification

CRM has four areas: Today for follow-ups; Contacts for people and client relationships; Inquiries for interest in a property; Showings for appointments and outcomes. Contacts offers Leads, Deal Contacts, Active Clients, Past Clients & Sphere, and All Contacts as saved view choices. A person remains one canonical contact across these areas.

Contact rows show a compact summary, one direct action, and a secondary action menu. Follow-up text is clipped to a fixed column, with the full text available in a drawer. Layout switches to cards when the available content width cannot accommodate the table. Bulk controls appear only after selection. Profiles use Overview, Activity, and Related, with edits and communication logging in focused dialogs.

Property interest and scheduled appointments remain separate: archiving an inquiry does not cancel or hide its scheduled showing. Adding another showing preserves the inquiry's attendee role. Deal participation remains independent of client representation.

## Loading behavior

Only typing is debounced. Recent views are retained in a bounded, 45-second memory cache scoped to tenant, user, role, assistant principal, and assignment. Changes invalidate cached views; responses from an earlier cache revision are ignored. Expired views revalidate on focus. Existing same-view data stays visible during refresh. Profile activity, related records, and permission evidence load when requested.

Dashboard counts use one scoped aggregate instead of thirteen separate reads. List and count queries execute together; owner and permitted deal metadata reads execute together. Compact lists omit financial/notes payloads and unnecessary activity and deal lookups. CRM pages and conversion tools load on demand.

## Verification

SQLite integration tests exercise counts, classification, ownership boundaries, profile sections, showing filtering, archive-independent appointment visibility, and atomic follow-up completion. Cache tests cover expiry, isolation, bounded retention, invalidation, and request revisions. Browser checks use synthetic records, long follow-up text, and viewports of 390, 1024, 1280, and 1440 pixels; they verify visible actions, pagination/search, owner/source preservation, attendee roles, and profile workflows.

With the same controlled 150 ms API delay, the baseline view switches measured 823–906 ms. The initial simplified run measured 13–192 ms, with cached switches at 13–29 ms. These measurements isolate UI behavior and are not a claim about authenticated production network latency.
