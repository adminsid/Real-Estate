import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import { apiFetch } from '@/utils/api'
import {
  CRM_CHANGED,
  crmCacheRevision,
  invalidateCRM,
  readCRMCache,
  writeCRMCache,
} from './crm-cache'

export function useCRMResource<T>(url: string | null) {
  const { user, principal, assistantAssignmentId } = useAuth()
  const scope = `${user?.tenantId}:${user?.id}:${user?.role}:${principal?.id}:${assistantAssignmentId}`
  const key = `${scope}:${url}`
  const cached = url ? readCRMCache<T>(scope, url) : undefined
  const [result, setResult] = useState<{ key: string; data?: T; error?: string; pending: boolean }>(
    { key, data: cached, pending: !cached }
  )
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => invalidateCRM(scope), [scope])
  useEffect(() => {
    const listener = (event: Event) => {
      if ((event as CustomEvent<string>).detail === scope) setRevision((value) => value + 1)
    }
    window.addEventListener(CRM_CHANGED, listener)
    return () => window.removeEventListener(CRM_CHANGED, listener)
  }, [scope])
  useEffect(() => {
    const revalidate = () => {
      if (url && readCRMCache<T>(scope, url) === undefined) setRevision((value) => value + 1)
    }
    window.addEventListener('focus', revalidate)
    return () => window.removeEventListener('focus', revalidate)
  }, [scope, url])
  useEffect(() => {
    if (!url || !user) return
    const value = readCRMCache<T>(scope, url)
    if (value !== undefined) {
      setResult({ key, data: value, pending: false })
      return
    }
    const controller = new AbortController()
    const requestRevision = crmCacheRevision(scope)
    setResult((previous) => ({
      key,
      data: previous.key === key ? previous.data : undefined,
      pending: true,
    }))
    void apiFetch<T>(url, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted || crmCacheRevision(scope) !== requestRevision) return
        writeCRMCache(scope, url, data)
        setResult({ key, data, pending: false })
      })
      .catch((error) => {
        if (!controller.signal.aborted && crmCacheRevision(scope) === requestRevision)
          setResult((previous) => ({
            key,
            data: previous.key === key ? previous.data : undefined,
            error: error instanceof Error ? error.message : 'Unable to load.',
            pending: false,
          }))
      })
    return () => controller.abort()
  }, [url, scope, key, revision, user?.id])
  const current =
    result.key === key ? result : { data: cached, pending: cached === undefined, error: undefined }
  return {
    data: url ? current.data : undefined,
    loading: !!url && current.pending && current.data === undefined,
    refreshing: !!url && current.pending && current.data !== undefined,
    error: current.error || '',
    refresh,
    scope,
  }
}

export function useCRMSearch(value: string) {
  const [search, setSearch] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSearch(value), 200)
    return () => clearTimeout(timer)
  }, [value])
  return search
}
