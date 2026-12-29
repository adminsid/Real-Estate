# 028: Isolate client and professional Connect sessions

Status: Accepted, December 3, 2026.

The reported same-browser role conflict was reproduced with the real invitation, client verification, Workspace handoff, and Connect session endpoints in a SQLite-backed integration test. Client sign-in and professional handoff both wrote __Host-pa_connect. Redeeming a professional handoff replaced the browser’s client token, so a second client tab and the Search account bridge resolved as an agent. The test failed with expected client, received agent. Changing only the professional cookie made that reproduction pass.

Keep the existing client cookie and remembered-client policy. Professional handoff now writes a separate host-only Secure HttpOnly cookie, __Host-pa_connect_staff. Professional pages and APIs use /connect/agent/ and /connect/agent/api/. Client pages and account APIs retain /connect/ and /connect/api/. The requested namespace selects a credential; the server must also validate the stored session’s role, tenant, expiry, current permissions, assignment, and supervision scope. A client token cannot become a professional token by renaming its cookie. There is no role fallback from client endpoints to a professional session.

Sign-out deletes only the selected role’s server session and cookie. Client re-verification does not replace professional access. Search’s cross-origin account APIs resolve only the client session; professional APIs reject foreign origins. Client duration/session-limit settings remain separate from the existing professional and supervised-session lifetimes. Workspace authentication is unchanged.

Existing valid professional tokens stored under the former shared cookie are accepted only in the explicit professional namespace. Validated tokens can be copied to the professional cookie without extending their expiry. Client verification also preserves such a valid legacy professional session before replacing the old cookie with a client token. A client credential already overwritten before this fix cannot be recovered from a one-way server hash; that client must restore access through the ordinary invited-client code flow.

Professional navigation, logout, PDF frames, and protected media preserve the namespace. Old professional client-detail bookmarks redirect to their professional equivalent. The UI labels professional access explicitly as Agent access · Workspace. No database migration or permission expansion is required.

Regression tests cover same-browser handoff, client re-verification, role-specific sign-outs, Search account resolution with both credentials, swapped-cookie rejection, legacy migration without extended expiry, foreign-origin professional API rejection, and professional media. Synthetic browser verification exercises both roles concurrently, navigation, PDF URLs, and both sign-out directions.
