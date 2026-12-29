# Connect client access

Workspace → Settings → Client access is available to brokers and administrators. The Settings tab contains Recommended, Maximum Security, and Custom profiles; login-code expiry and resend behavior; inactivity and absolute sign-in expiry; and a client session limit. Settings are tenant-scoped, versioned to prevent overwriting another operator's changes, and audited with the actual Workspace actor. Supervised access cannot change policies or end sessions.

The initial Custom settings keep clients signed in on their device for up to 180 days, with no inactivity timeout and no device limit. Codes initially expire in ten minutes and older codes expire only after a replacement email is sent successfully. The optional 12-hour legacy code lifetime does not make a delivered code reusable. The Recommended profile uses ten-minute codes, seven-day inactivity, a thirty-day sign-in limit, and five sessions. Maximum Security uses five-minute codes, fifteen-minute inactivity, twelve-hour sign-in expiry, and two sessions.

Clients choose **Keep me signed in on this device** when verifying a code. Their signed-in browser can reopen Connect without another email. On shared devices they can opt for a browser-session cookie with a maximum twelve-hour server session (or the shorter saved sign-in limit). Signing out, clearing site data, moving to a different device/browser profile, or reaching a session timeout requires another code. Existing sessions retain their issued expiry; reducing a saved timeout can end them earlier.

Background conversation polling does not count as activity. Visible pointer, keyboard, and scroll activity is reported at most once per minute. The embedded Search page reports activity only to the configured, authenticated Connect frame origin, with throttling. Revoked invitations, changed verified email, archived contacts, inactive assignments, and broker supervision limits continue to control access independently.

The Sessions manager lists active client devices with sign-in, last-use, and expiry times. Operators can search by name/email, end one session, or end all sessions for one client. These actions do not revoke the invitation or remove CRM records, messages, or saved searches. Staff sessions are excluded. A new sign-in at the configured session limit replaces the oldest active client session. Expired sessions do not consume that limit.

## Deployment

Apply `074_connect_client_access.sql` to the same Workspace D1 database as migration 072, before deploying the updated Workspace Worker and frontend. Migration 074 adds a tenant policy table, session metadata, browser-bound challenge delivery metadata, and an operator audit table. It does not depend on the separate listing-notes migration 073. Legacy sessions and codes issued during rollout remain readable.

Workspace deployment uses the reconciled current Workspace checkout. The Search activity bridge is packaged separately from the existing deployed Search baseline, preserving unrelated in-progress Search and listing-note changes. Public Search release controls and the owner-only preview Access policy are unchanged.

## Verification

Integration tests cover remembered and temporary sessions, absolute and inactivity expiry, real activity versus passive polling, management authorization, supervised-session denial, cross-origin rejection, stale policy edits, device limits, expired-session exclusion, delivered-code replacement, failed replacement delivery, retaining older single-use codes, ending one/all devices, audit attribution, and rollout compatibility. Local browser checks verified profile save/reload and ending one/all synthetic sessions through the real Worker. The page was inspected at desktop and 390-pixel phone widths without horizontal overflow.

## Live rollout — December 2, 2026

Migration `074_connect_client_access.sql` applied successfully as the only pending Workspace migration. Workspace version `4b627406-797e-44be-8389-5c1d6cb6ff26` serves the settings page and client policy enforcement. Private Search version `71fb3936-73c2-4024-b418-6eb5acffef0c` adds the scoped activity bridge.

The live settings and empty active-session list were verified using Siddhartha Lama's existing broker session. Initial settings are Custom: ten-minute codes, expire older codes on successful resend, no inactivity timeout, 180-day remembered sign-in, and unlimited sessions. The Connect session endpoint reports a 15,552,000-second remembered duration and 600-second code lifetime. Anonymous management requests return 401 with private/no-store; anonymous Search still redirects to owner-only Cloudflare Access. No real client sessions were ended during verification.

The reconciled Workspace passed 929 tests, typechecks, build, and Worker dry run. The Connect worktree passed 690 tests, typecheck, and build. The isolated Search package passed its typecheck, dry run, and origin/handshake/throttle/hidden-page/passive-resize activity checks. Local browser verification exercised saving a profile, reloading persisted settings, ending one device, ending all devices, and the 390-pixel layout.
