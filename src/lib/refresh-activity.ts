/** Conservatively defer automatic reloads after edits, during saves and during uploads. */
export function trackRefreshActivity() {
  let pending = 0
  const edited = new Set<Element>()
  const changed = (event: Event) => {
    const target = event.target
    if (
      target instanceof Element &&
      target.matches('input:not([type="search"]),textarea,select,[contenteditable="true"]')
    )
      edited.add(target)
  }
  const originalFetch = window.fetch
  const fetchWithActivity: typeof fetch = async (input, init) => {
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase()
    const mutation = !['GET', 'HEAD', 'OPTIONS'].includes(method)
    if (mutation) pending++
    try {
      return await originalFetch.call(window, input, init)
    } finally {
      if (mutation) pending--
    }
  }
  window.fetch = fetchWithActivity
  const originalSend = XMLHttpRequest.prototype.send
  const sendWithActivity: XMLHttpRequest['send'] = function (this: XMLHttpRequest, body) {
    pending++
    let finished = false
    const finish = () => {
      if (!finished) {
        finished = true
        pending--
      }
    }
    this.addEventListener('loadend', finish, { once: true })
    try {
      originalSend.call(this, body)
    } catch (error) {
      finish()
      throw error
    }
  }
  XMLHttpRequest.prototype.send = sendWithActivity
  document.addEventListener('input', changed, true)
  document.addEventListener('change', changed, true)
  return {
    canRefresh: () => pending === 0,
    canAutoRefresh() {
      for (const element of edited) if (!element.isConnected) edited.delete(element)
      if (pending || edited.size || document.querySelector('dialog[open], [aria-busy="true"]'))
        return false
      // Honor the existing unsaved-work protection in specialized editors as well.
      return window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    },
    dispose() {
      if (window.fetch === fetchWithActivity) window.fetch = originalFetch
      if (XMLHttpRequest.prototype.send === sendWithActivity)
        XMLHttpRequest.prototype.send = originalSend
      document.removeEventListener('input', changed, true)
      document.removeEventListener('change', changed, true)
    },
  }
}
