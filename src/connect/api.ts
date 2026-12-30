import { portalBase } from './portal-path'
export interface Client {
  kind: 'client'
  id: string
  name: string
  agent: string
  title: string | null
  goal: string
  unread: number
}

export interface Agent {
  kind: 'agent'
  name: string
  role: string
  broker: string | null
  canWrite: boolean
}

export interface ConnectSession {
  clientAccess: { sessionLifetime: number; codeLifetime: number }
  user: Client | Agent | null
  search: string | null
  workspace: string
}

export interface Person {
  id: string
  name: string
  email: string | null
  phone: string | null
  goal: string
  lifecycle: string
  agentName: string | null
  status: 'new' | 'active' | 'invited' | 'expired' | 'revoked' | 'needs_email'
  unread: number
}

export interface SavedSearch {
  sharedAt?: number | null
  id: string
  label: string
  query: string
}

export interface Message {
  propertySource?: string | null
  propertyId?: string | null
  id: string
  seq: number
  name: string
  author: 'client' | 'agent'
  body: string
  sentAt: number
}

export class ConnectApiError extends Error {
  constructor(message: string, public status: number) { super(message) }
}
export async function connectApi<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(portalBase() + '/api' + path, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
    ...(body === undefined ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success !== true) {
    throw new ConnectApiError(result?.error || 'Connect is temporarily unavailable.', response.status)
  }
  return result.data as T
}

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Please try again.'

export const personStatus: Record<Person['status'], string> = {
  new: 'Ready to invite',
  active: 'Connected',
  invited: 'Invited',
  expired: 'Invite expired',
  revoked: 'Access ended',
  needs_email: 'Invite needs sending',
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name
export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
