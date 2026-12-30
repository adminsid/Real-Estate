import {
  listingAgent,
  listingPhotos,
  listingPresentation,
  listingPrice,
  listingText,
} from '@/domain/listingContent'
import { getListingStreet, getListingPlace } from '@/domain/listingDisplay'
import type { ListingBranding, ListingRecord } from './listing-types'
import { escapeListingHTML as e } from './listing-print'
function publicURL(value: string | null | undefined, origin: string) {
  try {
    const url = new URL(value || '', origin)
    return value && ['https:', 'http:'].includes(url.protocol) ? url.href : ''
  } catch {
    return ''
  }
}
export function listingEmailContent(
  listing: ListingRecord,
  url: string,
  branding?: ListingBranding | null
) {
  const origin = new URL(url).origin
  const agent = listingAgent(listing, branding?.presentingAgent || branding?.listingAgent)
  const company = listingText(branding?.company.companyName) || agent.brokerage
  const logo = publicURL(branding?.company.companyLogoPublicUrl, origin)
  const portrait = publicURL(agent.avatar, origin)
  const photo = listingPhotos(listing)[0]
  const address = getListingStreet(listing)
  const place = getListingPlace(listing)
  const facts = listingPresentation(listing)
    .primaryFacts.filter((fact) => !['price', 'rent'].includes(fact.id) && listingText(fact.value))
    .map((fact) => `${fact.value} ${fact.label}`)
    .join(' · ')
  const description = listingText(listing.description)
  const excerpt =
    description.length > 240 ? description.slice(0, 237).replace(/\s+\S*$/, '') + '…' : description
  const html = `<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;background:#fff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;color:#0f172a">
    ${logo || company ? `<div style="padding:18px 24px;border-bottom:1px solid #e2e8f0">${logo ? `<img src="${e(logo)}" alt="${e(company)}" height="44" style="max-width:180px;height:44px;object-fit:contain;vertical-align:middle">` : e(company)}</div>` : ''}
    ${photo ? `<img src="${e(publicURL(photo, origin))}" alt="${e(address)}" width="600" style="width:100%;max-width:600px;height:280px;object-fit:cover;display:block">` : ''}
    <div style="padding:24px">${listingPrice(listing) ? `<p style="font-size:24px;font-weight:800;margin:0 0 10px;color:#0f2040">${e(listingPrice(listing))}</p>` : ''}
    <h2 style="margin:0 0 6px;font-size:22px">${e(address)}</h2>${place ? `<p style="margin:0 0 16px;color:#64748b">${e(place)}</p>` : ''}
    ${facts ? `<div style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:13px">${e(facts)}</div>` : ''}
    ${excerpt ? `<p style="font-size:14px;line-height:1.6;color:#475569">${e(excerpt)}</p>` : ''}
    <p style="text-align:center;margin:24px 0"><a href="${e(url)}" style="background:#0f2040;color:#fff;padding:14px 24px;border-radius:10px;text-decoration:none;display:inline-block;font-weight:700">View property &amp; photos</a></p>
    ${agent.name || agent.phone || agent.email ? `<table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid #e2e8f0"><tr>${portrait ? `<td width="58" style="padding-top:18px;vertical-align:top"><img src="${e(portrait)}" alt="${e(agent.name)}" width="48" height="48" style="border-radius:50%;object-fit:cover"></td>` : ''}<td style="padding-top:18px;font-size:13px;line-height:1.6">${agent.name ? `<strong>${e(agent.name)}</strong><br>` : ''}${company ? `${e(company)}<br>` : ''}${agent.phone ? `<a href="tel:${e(agent.phone.replace(/[^+\d]/g, ''))}">${e(agent.phone)}</a><br>` : ''}${agent.email ? `<a href="mailto:${e(agent.email)}">${e(agent.email)}</a>` : ''}</td></tr></table>` : ''}
    </div></div>`
  const plain = [
    address,
    place,
    listingPrice(listing),
    facts,
    excerpt,
    url,
    [agent.name, company, agent.phone, agent.email].filter(Boolean).join(' · '),
  ]
    .filter(Boolean)
    .join('\n\n')
  return { html, plain }
}
export async function copyListingEmail(content: {
  html: string
  plain: string
}): Promise<'rich' | 'plain'> {
  if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([content.html], { type: 'text/html' }),
          'text/plain': new Blob([content.plain], { type: 'text/plain' }),
        }),
      ])
      return 'rich'
    } catch {
      /* Some email/browser combinations support plain clipboard only. */
    }
  }
  await navigator.clipboard.writeText(content.plain)
  return 'plain'
}
