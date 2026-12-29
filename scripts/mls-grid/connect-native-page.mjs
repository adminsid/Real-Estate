// Shared allowlist for the authenticated gateway and its private Search entrypoint.
export function connectResource(path) {
  return path === '/' || /^\/listing\/(?:[a-z0-9-]{1,120}\/)?[\w-]{1,40}\/[\w-]{1,120}\/?$/.test(path)
    || /^\/api\/(?:search(?:\/count)?|search-updates|suggestions|featured|discovery|mortgage-benchmark|brand)$/.test(path)
    || /^\/api\/listing\/[\w-]{1,40}\/[\w-]{1,120}(?:\/enrich)?$/.test(path)
    || /^\/media\/[a-f0-9]{64}$/.test(path)
    || /^\/(?:[a-z0-9-]+\.(?:mjs|css|woff2|svg|png|json|txt)|vendor\/[A-Za-z0-9.-]+)$/.test(path)
    || ['/theme.css', '/guide', '/how-it-works', '/market-analysis', '/copyright'].includes(path)
}
const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export function nativeConnectPage(html, {client = false, supervision = ''} = {}) {
  const nav = `<header class="site-header app-header connect-native-header"><a class="connect-native-brand" href="/connect/">Connect <span>Prime America</span></a><nav aria-label="Connect navigation"><a href="/connect/">Home</a><a href="/connect/search" aria-current="page">Search</a>${client?'<a href="/connect/saved">Saved</a>':'<a href="/connect/clients">Clients</a>'}<a href="/connect/messages">Messages</a><a href="/connect/documents">Documents</a></nav></header>${supervision?`<div class="connect-native-supervision" role="status">${escape(supervision)} · Read-only supervision</div>`:''}`
  return html.replace('<body ', `<body data-connect-native="true" data-connect-client="${client}" `)
    .replace(/<header class="site-header app-header">[\s\S]*?<\/header>/, nav)
    .replace('</head>', '<link rel="stylesheet" href="/connect-native.css"></head>')
    .replaceAll('href="/your-search', 'href="/connect/saved')
    .replaceAll('href="/?', 'href="/connect/search?')
    .replaceAll('href="/"', 'href="/connect/search"')
}
