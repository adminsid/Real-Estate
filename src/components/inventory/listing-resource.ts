import { subscribeListingLive } from '@/lib/listing-live'
import { ListingCache } from './listing-cache'
import { consumeListingBoot, readListingBoot } from './listing-public-boot'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '@/context/AuthContext'
class ListingRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}
export async function listingRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: 'include',
    cache: 'no-store',
    ...options,
    headers: { 'Content-Type': 'application/json', ...options?.headers },
  })
  const body = await response.json().catch(() => null)
  if (!response.ok || !body || body.success === false || body.error)
    throw new ListingRequestError(body?.error || 'Listing service is unavailable. Please retry.', response.status)
  return body.success === true ? body.data : body
}
const cache = new ListingCache<unknown>()
let activeScope = '',
  revision = 0
const changed = 'listings-changed'
export function useListingResource<T>(url: string | null, publicView = false) {
  const { user, permissions, principal, assistantAssignmentId } = useAuth()
  const scope = publicView
    ? 'public'
    : `${user?.tenantId}:${user?.id}:${user?.role}:${principal?.id}:${assistantAssignmentId}:${JSON.stringify(permissions)}`
  if (!publicView && activeScope !== scope) {
    cache.clear()
    activeScope = scope
    revision++
  }
  const key = `${scope}:${url}`
  const read = (): T | undefined =>
    !publicView ? (cache.read(scope, url || '') as T | undefined) : undefined
  const boot = useRef(publicView && url ? { key, data: readListingBoot<T>(url) } : undefined)
  const initial = boot.current?.key === key ? boot.current.data : undefined
  const cached = read() ?? initial
  const [result, setResult] = useState<{ key: string; data?: T; error?: string; pending: boolean }>(
    { key, data: cached, pending: cached === undefined }
  )
  const [version, setVersion] = useState(0)
  const refresh = useCallback(() => {
    if (!publicView) {
      cache.clear()
      revision++
      window.dispatchEvent(new Event(changed))
    } else setVersion((value) => value + 1)
  }, [publicView])
  useEffect(() => {
    const mutate = () => setVersion((value) => value + 1)
    const focus = () => {
      if (!read()) setVersion((value) => value + 1)
    }
    window.addEventListener(changed, mutate)
    window.addEventListener('focus', focus)
    return () => {
      window.removeEventListener(changed, mutate)
      window.removeEventListener('focus', focus)
    }
  }, [key, publicView])
  useEffect(() => {
    if (!url || (!publicView && !user)) return
    const live = publicView ? /^\/api\/public\/(?:listings(?:[?]|$)|listing-(?:context|links)\/)/.test(url) : /^\/api\/listings(?:[/?]|$)/.test(url)
    if (!live) return
    return subscribeListingLive(scope, publicView, () => {
      if (!publicView) { cache.clear(); revision++ }
      window.dispatchEvent(new Event(changed))
    }, url)
  }, [scope, publicView, url, !!user])
  useEffect(() => {
    if (!url || (!publicView && !user)) return
    const data = read()
    if (data !== undefined) {
      setResult({ key, data, pending: false })
      return
    }
    if (
      publicView &&
      version === 0 &&
      boot.current?.key === key &&
      boot.current.data !== undefined
    ) {
      consumeListingBoot()
      return
    }
    const controller = new AbortController(),
      started = revision
    let active = true
    setResult((previous) => ({
      key,
      data: previous.key === key ? previous.data : undefined,
      pending: true,
    }))
    const request = publicView
      ? listingRequest<T>(url, { signal: controller.signal })
      : (cache.load(scope, url, () => listingRequest<T>(url)) as Promise<T>)
    void request
      .then((data) => {
        if (
          !active ||
          controller.signal.aborted ||
          (!publicView && (started !== revision || activeScope !== scope))
        )
          return
        setResult({ key, data, pending: false })
      })
      .catch((error) => {
        if (active && !controller.signal.aborted)
          setResult((previous) => ({
            key,
            data: publicView || (error instanceof ListingRequestError && [401,403,404].includes(error.status)) ? undefined : previous.key === key ? previous.data : undefined,
            error: error instanceof Error ? error.message : 'Unable to load listing.',
            pending: false,
          }))
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [key, url, publicView, version])
  const current =
    result.key === key ? result : { data: cached, pending: cached === undefined, error: '' }
  return {
    data: url ? current.data : undefined,
    error: current.error || '',
    loading: !!url && current.pending && current.data === undefined,
    refreshing: !!url && current.pending && current.data !== undefined,
    refresh,
  }
}
export function useListingSearch(value: string) {
  const [search, setSearch] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSearch(value), 200)
    return () => clearTimeout(timer)
  }, [value])
  return search
}

/** Pointer/focus prefetch reuses the authenticated cache and the in-flight request. */
export function prefetchListingResource(url: string) {
  if (!activeScope) return
  void cache.load(activeScope, url, () => listingRequest(url)).catch(() => {})
}
