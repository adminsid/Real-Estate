export function portalBase(pathname = window.location.pathname) {
  return /^\/connect\/agent(?:\/|$)/.test(pathname) ? '/connect/agent' : '/connect'
}

export function portalPath(path: string) {
  if (portalBase() === '/connect') return path
  if (/^\/connect\/agent(?:\/|\?|$)/.test(path)) return path
  if (/^\/connect(?:\/|\?|$)/.test(path)) return path.replace(/^\/connect/, '/connect/agent')
  if (path.startsWith('/media/')) return '/connect/agent' + path
  return path
}
