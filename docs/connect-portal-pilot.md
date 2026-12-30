# Connect portal pilot

The first Connect release has two entry paths. An agent invites a customer from the existing Workspace CRM contact. The customer opens the invitation and uses the invited email address to request a one-time code. An agent opens Connect from Workspace or uses **Agent access** on Connect. A supervising broker brings the existing Workspace view-as-agent session into Connect, with both identities visible and read-only client access.

Workspace remains the authority for contacts, contact assignments, and professional roles. Each Connect session checks current access in the database. Revoking a CRM invitation, changing its verified email, archiving its contact, or deactivating its assigned agent ends access. Reissuing an invitation creates a new grant. Client messages and saved searches belong to the CRM contact, and an invitation grants access only to that contact.

## Pilot configuration

Build the Workspace and Connect assets together with `npm run build`. The Connect app has its own asset entry point under `/connect/`. The Workspace Worker serves it on the configured Connect origin. Attaching a hostname and enabling the feature are environment-specific actions.

| Setting | Purpose |
| --- | --- |
| `CONNECT_ORIGIN` | Exact HTTPS origin for the private Connect environment. Loopback HTTP is available for local testing. |
| `CONNECT_TENANT_ID` | The Workspace tenant approved for this pilot. The CRM, staff handoff, and client session checks use this tenant. |
| `APP_BASE_URL` | The Workspace origin users sign into for the agent handoff. |
| `FROM_EMAIL` and `EMAIL` | The existing Workspace transactional sender and Workers binding. Verify mail delivery using an address controlled by the pilot operator. |
| `CONNECT_SEARCH_ORIGIN` | The exact origin of the eligible property search service. |
| `CONNECT_EMBED_ORIGIN` | On the property search service, the single Connect origin allowed to frame its `/embed` route. The Search service applies its existing release and eligibility checks. |

The Workspace database needs migration `072_connect_portal.sql` before enabling the portal. Apply it to the pilot database first. The binding and tenant should point to the same environment as the Workspace contacts. Once the portal and Search origins are connected, the **Save search** button in the embedded search stores the filters with the client’s Connect account.

## Acceptance

Using controlled test contacts, send and accept a client invitation, sign in through Workspace as the assigned agent, exchange messages, save and reopen a listing search, and confirm that broker supervision follows the current Workspace view-as-agent session. End the supervision session in Workspace and revoke the client invitation from the contact. Confirm that the corresponding Connect data requests then require access again.

The first pilot uses one-time email codes for clients. Saved-search email notifications, tour records, video notes, signing, and loan documents are separate product increments. The signing provider can be selected and integrated after validating the portal workflow.

## December 1, 2026 reconciliation

The operator approved `https://connect.primeamericany.com` for `tenant_primeamerica`, Workspace at `https://workspace.primeamericany.com`, Search at `https://preview-search.primeamericany.com`, and Siddhartha Lama / `lama@primeamericany.com` as the controlled pilot operator and recipient. Siddhartha's current Workspace role is `broker`. A separate approved salesperson is still needed for the broker view-as-agent acceptance step.

The live `re-workspace-db` migration ledger includes `064_operations_project_access.sql` and all current Workspace migrations through `071_workspace_date_time_formats.sql`. There were no Connect tables and no applied `064_connect_portal.sql`. The unapplied Connect schema has therefore been renamed to `072_connect_portal.sql`; its SQL is unchanged. Existing applied migrations and ledger entries must retain their names. If another database already contains the old Connect migration or tables, inspect that database before applying anything; do not replay the renamed CREATE statements.

The current Workspace checkout at `/Users/siddharthalama/dev/real-estate` now contains the Connect integration alongside its existing local work. Its newer CRM overview includes Connect access beneath Contact facts. Both scheduled email jobs and the `ListingEvents` / `OperationsRoom` exports and bindings are preserved. Connect packages its approved logo, fonts, and font licenses in `src/connect/artwork`, so building Workspace no longer needs the Search asset directory. The isolated integration copy and the current Workspace each pass the combined 916-test suite. A schema-only export of the target database accepted migration 072 locally with existing schema objects unchanged and a clean foreign-key check.

**Workspace deployment source:** use the reconciled current Workspace checkout, not the older Workspace snapshot in `codex/connect-portal`. Deploying the latter directly would omit current Workspace functionality. Search preview deployment uses the Connect worktree, which contains the latest Search artwork plus the Connect embed changes. Do not deploy `wrangler.production.jsonc` or open public Search release controls for this pilot.

Recorded pre-pilot deployed versions:

- Workspace: `2e8cb3b8-8f9c-49d8-97ea-486181c69f12`.
- Search preview: `77129015-5a5a-4dce-a66c-37a4038e1f7f`.
- Workspace's deployed `DB`, `EMAIL`, `APP_BASE_URL`, `FROM_EMAIL`, service bindings, and both Durable Object bindings were checked. Connect variables and the hostname were not configured yet. Search preview had no `CONNECT_EMBED_ORIGIN`.
- The sender remains `noreply@primeamericarealestate.com`. The current OAuth session lacks Email Sending management scope, so inspecting domain sending settings returned an authentication error. This does not establish whether Worker delivery succeeds: verify the existing EMAIL binding with the approved recipient during acceptance. Never enable remote email bindings in local test runs.

From the reconciled Workspace checkout, run the required test, typecheck, build, and Worker dry run. Confirm that **only** `072_connect_portal.sql` is pending with `npx wrangler d1 migrations list DB --env '' --remote`, then apply with `npx wrangler d1 migrations apply DB --env '' --remote`. Deploy Workspace with `npx wrangler deploy --env ''`. The empty environment explicitly selects the existing top-level `re-workspace` Worker and database, rather than the unbound staging configuration.

In the Connect worktree, build Search with `npm run search:build:production`, run both Search typechecks, and dry-run/deploy only `workers/property-search/wrangler.jsonc`. This supplies the existing private preview's live-data template while preserving owner-only Cloudflare Access. `CONNECT_EMBED_ORIGIN` permits only the approved Connect origin on `/embed`; clients still need eligibility under Search's existing Access policy.

## Pilot acceptance evidence

Live deployment and invitation delivery are verified; the remaining acceptance steps are pending. A successful deployment does not prove authenticated handoff, messaging, saved searches, supervision ending, or revocation. The initial browser session was signed in as Admin. A separate Chrome profile subsequently completed normal Workspace sign-in as the approved Siddhartha identity using the browser’s existing saved credentials; the account menu visibly identified Siddhartha Lama. No production session was synthesized.

Use a clearly named disposable CRM contact with email `lama@primeamericany.com` and assignment to the approved pilot professional. Avoid changing an existing real client just to exercise the pilot. Record the test contact ID and results here. After revocation, leave the test contact clearly identified and the invitation revoked; do not remove real CRM records. Signing, saved-search email alerts, tours, and document uploads remain deferred.

### Deployed pilot (December 1)

- Applied `072_connect_portal.sql` to `re-workspace-db`; it was the only pending migration. Wrangler executed 15 commands successfully.
- Workspace version `141ab26d-5fe0-4d3e-9da8-e0ee56b7b542` serves Connect on its new custom domain. Existing Workspace routes, the app custom domain, scheduled jobs, and bindings remain configured.
- Search preview version `6ed472fe-5950-44db-aecf-a06b59609c43` includes the approved Connect embed origin. Anonymous `/embed` still redirects to Cloudflare Access; public Search release controls were not changed.
- Disposable CRM contact `con_4c1832b06e8e` (`Connect Pilot Test`, source `Connect pilot test`) is assigned to Siddhartha Lama. It contains no real client details and uses only the operator-approved `lama@primeamericany.com` mailbox.
- The existing Admin browser session created the test contact and issued its invitation. Workspace displayed **Invited** and **Invitation emailed to lama@primeamericany.com**. Gmail confirmed inbox delivery from `noreply@primeamericarealestate.com`, subject **You’re invited to Prime America Connect**, message `1a234e339ef05a97`.
- Anonymous Workspace Connect API returns 401 with private/no-store, and `app.primeamericarealestate.com` still responds 200.
- The new hostname initially returned name-not-resolved during DNS propagation. Cloudflare now reports its custom domain enabled, public DNS returns Cloudflare addresses, and both Chrome and the in-app browser load Connect over HTTPS. Anonymous `/connect/` returns 200 with private/no-store and noindex/nofollow; `/connect/api/session` returns no signed-in user; protected `/connect/api/contacts` returns 401. The bundled logo and fonts respond 200.

- Client sign-in code email delivery was confirmed in Gmail (message `1a234e4675ce877d`). The connector withholds one-time codes, so client verification is waiting for the operator-provided code; do not obtain production authentication secrets to bypass sign-in.
- Automatic approval review blocked the initial staff SSO attempt because that Chrome profile was signed in as Admin. The prerequisite was subsequently resolved by normal Workspace sign-in as Siddhartha in a separate Chrome profile. Its Workspace account menu and Connect dashboard both visibly identify Siddhartha Lama. The approved staff handoff succeeded, and his Connect client profile correctly shows `con_4c1832b06e8e` as Invited with Siddhartha as assigned agent. The original Admin SSO was not retried. A salesperson for Siddhartha's broker-supervision check remains unspecified.
- Automatic approval review also rejected downloading the entire deployed Worker bundle due to potential sensitive implementation/configuration. Read-only deployment, route, binding, and variable-name metadata were used instead; no live Worker bundle was copied.

### Remaining operator input

1. Provide the six-digit code from **Your Connect sign-in code** (or enter it in the in-app Connect tab). The code requested at approximately 10:55 PM Eastern expires after ten minutes; request a fresh one if needed. Keep verification in the same browser that requested it.
2. Name an approved salesperson account for Siddhartha's read-only view-as-agent supervision check. Siddhartha is a broker and cannot supervise himself.

After client sign-in, verify client/staff messaging in the two existing browser profiles, saved Search filters and reopening after reload, supervision ending, and invitation revocation. The disposable invitation remains pending and has not been revoked, because acceptance is waiting on sign-in. All automated suites passed, but those live steps are not yet accepted.

## Remembered client sign-in

Clients can leave **Keep me signed in on this device** selected when verifying their email code. A new client sign-in then sets a persistent, Secure, HttpOnly, host-only cookie and a server-side session lasting up to 180 days. Reopening Connect in the same browser reuses that session without sending another code. Clearing site data, using a different browser/profile/device, explicitly signing out, or reaching the session expiry requires a fresh code. Existing sessions keep their previously issued expiry until the client signs in again.

On shared devices, clients can uncheck the option. Connect then uses a browser-session cookie and a server-side lifetime of at most 12 hours. Browser session restoration may retain session cookies, so explicit sign-out remains available. Neither choice extends staff or broker-supervision sessions. Invitation revocation, contact eligibility, changed verified email, and active professional assignment are still checked on every protected request.

Email codes remain single-use; the initial code lifetime is ten minutes and brokerage management can change it in Client access settings. Making a code reusable or keeping it valid longer is not needed for remembered visits. The complete settings and sessions manager require migration `074_connect_client_access.sql`; see [Connect client access](connect-client-access.md). Regression tests exercise a return after 45 days with no new email, remembered-session expiry at 180 days, temporary-session expiry, sign-out, and revocation.

## Client access settings and sessions manager

The full settings page is implemented at Workspace `/settings?tab=client-access`, with policy presets, code controls, inactivity and absolute expiry, device limits, and individual/all-client session termination. See [Connect client access](connect-client-access.md) for behavior, deployment, and verification.

Full client-access settings are live as of December 2, 2026. Workspace version `4b627406-797e-44be-8389-5c1d6cb6ff26`; Search activity bridge version `71fb3936-73c2-4024-b418-6eb5acffef0c`. The live page was verified with the approved broker identity. See [client-access rollout evidence](connect-client-access.md#live-rollout--december-2-2026).
