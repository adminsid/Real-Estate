export interface ClientAccessPolicy {
  codeLifetime: number
  inactivity: number
  sessionLifetime: number
  sessionLimit: number
  expireOnResend: boolean
}

export const CODE_LIFETIMES = [300, 600, 900, 1800, 3600, 43200] as const
export const INACTIVITY_LIMITS = [0, 900, 3600, 86400, 604800, 2592000] as const
export const SESSION_LIFETIMES = [43200, 86400, 604800, 2592000, 7776000, 15552000] as const
export const SESSION_LIMITS = [0, 2, 5, 10] as const

export const CLIENT_ACCESS_PROFILES: Record<'recommended' | 'maximum', ClientAccessPolicy> = {
  recommended: { codeLifetime: 600, inactivity: 604800, sessionLifetime: 2592000, sessionLimit: 5, expireOnResend: true },
  maximum: { codeLifetime: 300, inactivity: 900, sessionLifetime: 43200, sessionLimit: 2, expireOnResend: true },
}

export const DEFAULT_CLIENT_ACCESS: ClientAccessPolicy = {
  codeLifetime: 600, inactivity: 0, sessionLifetime: 15552000, sessionLimit: 0, expireOnResend: true,
}

export function durationLabel(seconds: number): string {
  if (!seconds) return 'None'
  if (seconds < 3600) return `${seconds / 60} minute${seconds === 60 ? '' : 's'}`
  if (seconds < 86400) return `${seconds / 3600} hour${seconds === 3600 ? '' : 's'}`
  return `${seconds / 86400} day${seconds === 86400 ? '' : 's'}`
}
