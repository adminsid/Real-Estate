/** Public listing routing is shared by the viewer, notification scope and gateway. */
export function isPublicListingView(pathname: string, search = '') {
  if (pathname.startsWith('/public/') || /^\/(p|s)\//.test(pathname)) return true
  if (!pathname.startsWith('/inventory/listings/')) return false
  const params = new URLSearchParams(search)
  return params.has('sharedBy') || params.get('preview') === 'true'
}
