# Team & HR roster sync

Open **Team & HR → Sync roster**. The dialog explains the changes before **Sync now** starts the request, stays open during the sync, and shows the comparison when it finishes. The brokerage company license number must be configured in Tenant Branding settings.

The state roster comes from NY DOS's active license dataset, using the business name associated with the configured company license. Sync compares it with saved Workspace profiles, including disabled profiles, so renewing a license does not enable an account.

Automatic updates require a unique matching license number and a NY (or unspecified) license state. Names alone never establish a match. The license expiration date and NY jurisdiction are updated on the existing profile. Missing or invalid state expiration dates preserve the saved value. Matching credentials that already agree are not rewritten.

Results show:

- **Profiles updated:** each person's saved expiration and the NY DOS expiration that replaced it; state corrections are also shown.
- **Already up to date:** profiles whose license details already agree.
- **Needs your review:** missing license numbers, other-state credentials, licenses absent from this brokerage's roster, duplicate Workspace license numbers, missing state expiration dates, or profiles changed during sync. Each row explains the next action.
- **NY DOS records without a Workspace match:** state license records that have no corresponding NY license in Workspace. These records do not create accounts or profiles.

Select a Workspace person's name in the results to open their Team & HR profile. Sync refreshes the roster data and the displayed last successful sync time without reloading the session.

No team members are added or removed, no account is enabled or disabled, and roles and HR workflows are unchanged. A missing state record is a review item, not proof that someone left the brokerage. An empty, malformed, conflicting, or truncated registry response fails before changes are saved. Credential writes and the successful-sync snapshot commit in one D1 batch; concurrent edits to a credential cause that profile's update to be skipped and flagged for review.
