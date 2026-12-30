import { describe, expect, it } from 'vitest'
import { crmCacheRevision, invalidateCRM, readCRMCache, writeCRMCache } from './crm-cache'

describe('account-scoped CRM view cache', () => {
  it('reuses a recent view and expires it after the refresh window', () => {
    readCRMCache('scope-a', '/contacts', 0)
    writeCRMCache('scope-a', '/contacts', { names: ['A'] }, 1000)
    expect(readCRMCache('scope-a', '/contacts', 2000)).toEqual({ names: ['A'] })
    expect(readCRMCache('scope-a', '/contacts', 46000)).toBeUndefined()
  })
  it('does not expose another user’s data or accept a late response from their session', () => {
    readCRMCache('tenant-a:agent:principal-a', '/contacts', 0)
    writeCRMCache('tenant-a:agent:principal-a', '/contacts', { names: ['Private'] }, 0)
    expect(readCRMCache('tenant-b:agent:principal-b', '/contacts', 1)).toBeUndefined()
    writeCRMCache('tenant-a:agent:principal-a', '/contacts', { names: ['Late response'] }, 1)
    expect(readCRMCache('tenant-b:agent:principal-b', '/contacts', 2)).toBeUndefined()
  })
  it('invalidates all views for a changed account without affecting another active account', () => {
    readCRMCache('scope-c', '/contacts', 0)
    writeCRMCache('scope-c', '/contacts', { names: ['A'] }, 0)
    writeCRMCache('scope-c', '/stats', { total: 1 }, 0)
    invalidateCRM('other')
    expect(readCRMCache('scope-c', '/stats', 1)).toEqual({ total: 1 })
    invalidateCRM('scope-c')
    expect(readCRMCache('scope-c', '/contacts', 1)).toBeUndefined()
    expect(readCRMCache('scope-c', '/stats', 1)).toBeUndefined()
  })
  it('bounds retained views', () => {
    readCRMCache('scope-d', '/contacts', 0)
    for (let i = 0; i < 25; i++) writeCRMCache('scope-d', `/contacts?page=${i}`, { page: i }, 0)
    expect(readCRMCache('scope-d', '/contacts?page=0', 1)).toBeUndefined()
    expect(readCRMCache('scope-d', '/contacts?page=24', 1)).toEqual({ page: 24 })
  })
  it('marks requests started before a mutation as stale', () => {
    readCRMCache('scope-e', '/contacts', 0)
    const started = crmCacheRevision('scope-e')
    invalidateCRM('scope-e')
    expect(crmCacheRevision('scope-e')).not.toBe(started)
    expect(crmCacheRevision('different-session')).toBe(-1)
  })
})
