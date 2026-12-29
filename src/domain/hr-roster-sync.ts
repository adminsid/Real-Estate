export interface RosterSyncPerson {
  id: string
  name: string
  email: string
  licenseNumber: string | null
}
export interface RosterSyncUpdate extends RosterSyncPerson {
  previousExpirationDate: string | null
  expirationDate: string
  previousState: string | null
}
export type RosterReviewReason = 'missing_license' | 'other_state' | 'not_found' | 'duplicate_license' | 'missing_expiration' | 'profile_changed'
export interface RosterSyncResult {
  businessName: string
  licenseNumber: string
  licenseHolderName: string | null
  licenseType: string | null
  licenseExpirationDate: string | null
  syncedAt: string
  totalAgents: number
  workspaceUsers: number
  matchedUsers: number
  updatedUsers: number
  unchangedUsers: number
  updatedUsersList: RosterSyncUpdate[]
  unchangedUsersList: (RosterSyncPerson & { expirationDate: string })[]
  reviewUsersList: (RosterSyncPerson & { reason: RosterReviewReason })[]
  registryOnlyList: { name: string; licenseNumber: string; expirationDate: string | null }[]
}
