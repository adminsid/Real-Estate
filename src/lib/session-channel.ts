/** A same-origin hint only: recipients always refetch their own authenticated state. */
export function sessionChannel(scope: string | undefined, onChange: () => void) {
  if (!scope) return { publish() {}, close() {} }
  const name = `workspace-sync:${scope}`
  let channel: BroadcastChannel | undefined
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(name)
      channel.onmessage = (event) => {
        if (event.data === 'changed') onChange()
      }
    }
  } catch {
    /* Storage events and periodic checks remain available. */
  }
  const storage = (event: StorageEvent) => {
    if (event.key === name && event.newValue) onChange()
  }
  if (!channel) window.addEventListener('storage', storage)
  return {
    publish() {
      if (channel) {
        channel.postMessage('changed')
        return
      }
      try {
        localStorage.setItem(name, crypto.randomUUID())
        localStorage.removeItem(name)
      } catch {
        /* Private browsing can disable storage; server polling still works. */
      }
    },
    close() {
      channel?.close()
      window.removeEventListener('storage', storage)
    },
  }
}
