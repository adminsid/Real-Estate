import { useCallback, useEffect, useState } from 'react'
import type { UserOnboardingState } from '@/domain/onboarding'

const CACHE_KEY = 're_workspace_onboarding_tips_v1'

function readCachedTips(): string[] {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : []
  } catch {
    return []
  }
}

function writeCachedTips(tips: string[]) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(tips))
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function useUserOnboarding() {
  const [state, setState] = useState<UserOnboardingState | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const reload = useCallback(async () => {
    try {
      const res = await fetch('/api/user/onboarding', { credentials: 'include' })
      if (!res.ok) return
      const json = await res.json().catch(() => null)
      if (json?.success && json.data) {
        const data = json.data as UserOnboardingState
        setState(data)
        writeCachedTips(data.dismissedTips || [])
      }
    } catch {
      // Quiet fallback; dashboard remains usable
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const patch = useCallback(async (body: Record<string, unknown>) => {
    setSaving(true)
    try {
      const res = await fetch('/api/user/onboarding', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json().catch(() => null)
      if (res.ok && json?.success && json.data) {
        setState((prev) =>
          prev
            ? {
                ...prev,
                dismissed: Boolean(json.data.dismissed),
                completedSteps: Array.isArray(json.data.completedSteps)
                  ? json.data.completedSteps
                  : prev.completedSteps,
                dismissedTips: Array.isArray(json.data.dismissedTips)
                  ? json.data.dismissedTips
                  : prev.dismissedTips,
              }
            : prev,
        )
        if (Array.isArray(json.data.dismissedTips)) {
          writeCachedTips(json.data.dismissedTips)
        }
      }
    } finally {
      setSaving(false)
    }
  }, [])

  const dismiss = useCallback(() => patch({ dismissed: true }), [patch])
  const reopen = useCallback(() => patch({ reset: true }), [patch])
  const resetOnboarding = useCallback(
    () => patch({ resetOnboarding: true }),
    [patch],
  )
  const resetTips = useCallback(() => {
    writeCachedTips([])
    return patch({ resetTips: true })
  }, [patch])
  const completeStep = useCallback(
    (stepId: string) => patch({ completeStep: stepId }),
    [patch],
  )
  const uncompleteStep = useCallback(
    (stepId: string) => patch({ uncompleteStep: stepId }),
    [patch],
  )
  const dismissTip = useCallback(
    (tipId: string) => {
      const merged = Array.from(new Set([...readCachedTips(), tipId]))
      writeCachedTips(merged)
      return patch({ dismissTip: tipId })
    },
    [patch],
  )

  return {
    state,
    loading,
    saving,
    reload,
    dismiss,
    reopen,
    resetOnboarding,
    resetTips,
    completeStep,
    uncompleteStep,
    dismissTip,
  }
}

export async function resetUserOnboardingFromSettings(): Promise<boolean> {
  const res = await fetch('/api/user/onboarding', {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resetOnboarding: true }),
  })
  const json = await res.json().catch(() => null)
  return Boolean(res.ok && json?.success)
}

export async function resetUserTipsFromSettings(): Promise<boolean> {
  writeCachedTips([])
  const res = await fetch('/api/user/onboarding', {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resetTips: true }),
  })
  const json = await res.json().catch(() => null)
  return Boolean(res.ok && json?.success)
}

export function useModuleTip(tipId: string) {
  const [dismissed, setDismissed] = useState<boolean>(() =>
    readCachedTips().includes(tipId),
  )

  useEffect(() => {
    let cancelled = false
    fetch('/api/user/onboarding', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled || !json?.success || !json.data) return
        const tips: string[] = Array.isArray(json.data.dismissedTips)
          ? json.data.dismissedTips
          : []
        writeCachedTips(tips)
        if (tips.includes(tipId)) setDismissed(true)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [tipId])

  const dismiss = useCallback(() => {
    setDismissed(true)
    const merged = Array.from(new Set([...readCachedTips(), tipId]))
    writeCachedTips(merged)
    void fetch('/api/user/onboarding', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dismissTip: tipId }),
    }).catch(() => {})
  }, [tipId])

  return { dismissed, dismiss }
}
