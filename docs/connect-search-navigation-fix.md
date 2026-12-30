# Search → Connect navigation fix

December 3, 2026.

The Search header always attached returnSearch, including for authenticated clients. Connect then interpreted that parameter on every authenticated render, sending normal portal navigation back to Search. Regression tests reproduced both ends before the fix: the real header initializer produced a return URL for signed-in and unknown sessions, and the previous return policy redirected an already signed-in client.

Search now links directly to Connect for signed-in or unknown session states. The explicit signed-out Sign in link retains a return target and updates it at click time to the current results/listing URL. Connect honors a Search return only after a client completes code verification on that page. Existing sessions ignore stale return links. Fresh returns still require the exact configured Search origin and reject embedded credentials or invalid URLs. The legacy local returnTo path is also restricted to a fresh client sign-in. Professional sessions and the role-isolation fix are unchanged.

## Verification

- Workspace: 117 files / 953 tests passed, typecheck, full production build, and intended Wrangler dry run passed.
- Search worktree: 93 files / 726 tests passed, frontend and both Search typechecks, production Search build, and intended Wrangler dry run passed.
- Nine return-policy tests cover already-authenticated clients, fresh verification, agent sessions, missing configuration, and untrusted targets. Four tests exercise the real Search header initializer with signed-in, signed-out, unavailable status, and changed filters.
- Synthetic browser verification confirmed that an old returnSearch link stays in Connect for a remembered client. A signed-out client followed Search’s Sign in link, used a locally captured synthetic code, returned to exactly the original Queens results URL including sort/layout parameters, then clicked Connect and arrived at the portal with no bounce.
- Synthetic email was intercepted locally; no real client message, email, offer, or contact edit was sent. Temporary synthetic browser tabs were closed.

## Deployment

Workspace/Connect re-workspace: b5a350a4-b3db-41b1-ba43-181c06db5cd9.
Public Search prime-property-search: e0479685-4b54-49d0-a1fd-b5626b29c009.
No schema or configuration changes. The private Search preview deployment is retained.

Live verification reused the existing approved Connect Pilot Test client session without requesting another real email/code. Search showed Signed in and its Connect link targeted the portal root without returnSearch. Clicking it opened Connect Home and stayed there. An older URL containing returnSearch also stayed in Connect for the authenticated client. The page was returned to the clean Home URL. The synthetic preview server was stopped.
