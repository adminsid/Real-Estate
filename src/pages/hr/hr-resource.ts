import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import { apiFetch } from '@/utils/api'

const changed = 'hr-resource-changed'
let activeScope = ''
let generation = 0
const cache = new Map<string, { value: unknown; expires: number }>()
function activate(scope: string) {
  if (activeScope !== scope) {
    cache.clear()
    activeScope = scope
    generation++
  }
}
export function clearHR(scope: string) {
  activate(scope)
  cache.clear()
  generation++
  window.dispatchEvent(new CustomEvent(changed, { detail: scope }))
}
export function useHRResource<T>(url: string | null) {
  const { user, permissions } = useAuth()
  const scope = `${user?.tenantId}:${user?.id}:${user?.role}:${JSON.stringify(permissions)}`
  activate(scope)
  const key = `${scope}:${url}`
  const read = () => {
    const entry = cache.get(key)
    return entry && entry.expires > Date.now() ? (entry.value as T) : undefined
  }
  const cached = read()
  const [state, setState] = useState<{ key: string; data?: T; error?: string; pending: boolean }>({
    key,
    data: cached,
    pending: cached === undefined,
  })
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => clearHR(scope), [scope])
  useEffect(() => {
    const update = (event: Event) => {
      if ((event as CustomEvent<string>).detail === scope) setRevision((v) => v + 1)
    }
    const focus = () => {
      if (url && !read()) setRevision((v) => v + 1)
    }
    window.addEventListener(changed, update)
    window.addEventListener('focus', focus)
    return () => {
      window.removeEventListener(changed, update)
      window.removeEventListener('focus', focus)
    }
  }, [scope, key])
  useEffect(() => {
    if (!url || !user) return
    const data = read()
    if (data !== undefined) {
      setState({ key, data, pending: false })
      return
    }
    const controller = new AbortController()
    const started = generation
    setState((previous) => ({
      key,
      data: previous.key === key ? previous.data : undefined,
      pending: true,
    }))
    void apiFetch<T>(url, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted || generation !== started || activeScope !== scope) return
        if (cache.size >= 32) cache.delete(cache.keys().next().value!)
        cache.set(key, { value: data, expires: Date.now() + 30000 })
        setState({ key, data, pending: false })
      })
      .catch((error) => {
        if (!controller.signal.aborted && generation === started)
          setState((previous) => ({
            key,
            data: previous.key === key ? previous.data : undefined,
            error: error instanceof Error ? error.message : 'Unable to load.',
            pending: false,
          }))
      })
    return () => controller.abort()
  }, [key, url, scope, revision])
  const current =
    state.key === key ? state : { data: cached, pending: cached === undefined, error: '' }
  return {
    data: url ? current.data : undefined,
    loading: !!url && current.pending && current.data === undefined,
    refreshing: !!url && current.pending && current.data !== undefined,
    error: current.error || '',
    refresh,
    scope,
  }
}
export function useHRSearch(value: string) {
  const [search, setSearch] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSearch(value), 200)
    return () => clearTimeout(timer)
  }, [value])
  return search
}
