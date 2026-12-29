import type { ListingRecord, ListingBranding } from './listing-types'
import { getListingStreet, getListingPlace } from '@/domain/listingDisplay'
import {
  listingPhotos,
  listingPrice,
  listingText,
  listingPresentation,
  listingAgent,
} from '@/domain/listingContent'
import { createPrintExcerpt, selectListingPrintLayout } from '@/lib/listingPrintLayout'
export const escapeListingHTML = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
export function listingEmailHTML(listing: ListingRecord, url: string) {
  const image = listingPhotos(listing)[0]
  return `<div style="font-family:Arial,sans-serif;max-width:640px;color:#203044">${image ? `<img src="${escapeListingHTML(image)}" alt="${escapeListingHTML(getListingStreet(listing))}" style="width:100%;max-height:360px;object-fit:cover">` : ''}<h2>${escapeListingHTML(getListingStreet(listing))}</h2>${listingPrice(listing) ? `<p>${escapeListingHTML(listingPrice(listing))}</p>` : ''}${listingText(listing.description) ? `<p>${escapeListingHTML(listingText(listing.description))}</p>` : ''}<p><a href="${escapeListingHTML(url)}">View property and contact the agent</a></p></div>`
}
export function listingFlyerHTML(
  listing: ListingRecord,
  branding?: ListingBranding | null,
  origin = window.location.origin
) {
  const e = escapeListingHTML
  const absolute = (value: string) => {
    try {
      const url = new URL(value, origin)
      return ['https:', 'http:'].includes(url.protocol) ? url.href : ''
    } catch {
      return ''
    }
  }
  const agent = listingAgent(listing, branding?.presentingAgent || branding?.listingAgent)
  const company = listingText(branding?.company.companyName) || agent.brokerage
  const logo = branding?.company.companyLogoPublicUrl
  const photos = listingPhotos(listing).slice(0, 6).map(absolute).filter(Boolean)
  const description = listingText(listing.description)
  const layout = selectListingPrintLayout(description, photos.length)
  const facts = [
    ...listingPresentation(listing).primaryFacts.filter((fact) => listingText(fact.value)),
    ...(listingText(listing.mlsNumber)
      ? [{ id: 'mls', label: 'MLS #', value: listing.mlsNumber! }]
      : []),
  ].slice(0, 8)
  const address = getListingStreet(listing)
  const place = getListingPlace(listing)
  const specs = `<div class="specs-grid">${facts.map((fact) => `<div class="spec-item"><div class="spec-label">${e(fact.label)}</div><div class="spec-value">${e(fact.value)}</div></div>`).join('')}</div>`
  const contact = [agent.phone, agent.email].filter(Boolean).map(e).join(' · ')
  const compliance = `<footer class="footer-compliance"><img class="equal-housing" src="${e(absolute('/images/equal-housing-opportunity.gif'))}" alt="Equal Housing Opportunity">${listingText(listing.listingAgentBrokerage) ? `Listing courtesy of ${e(listingText(listing.listingAgentBrokerage))}. ` : ''}Listing information is supplied by the source and is subject to change. Verify property details with the responsible agent.</footer>`
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Flyer — ${e(address)}</title><style>
          @page {
            size: letter portrait;
            margin: 0.35in;
          }
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body {
            font-family: Arial, sans-serif;
            margin: 0;
            padding: 0;
            color: #1a1a1a;
            background: #fff;
          }
          .print-page { padding: 20px; }
          .two-page .cover-page {
            min-height: 10.1in;
            display: flex;
            flex-direction: column;
          }
          .two-page .detail-page {
            display: block;
            break-before: page;
            page-break-before: always;
          }
          .one-page .detail-page, .two-page .one-page-details { display: none; }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 2px solid #0F2040;
            padding-bottom: 14px;
            margin-bottom: 16px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .logo-container {
            display: flex;
            align-items: center;
            gap: 12px;
          }
          .logo {
            max-height: 46px;
            max-width: 140px;
            object-fit: contain;
          }
          .company-name {
            font-size: 18px;
            font-weight: 800;
            color: #0F2040;
          }
          .tagline {
            font-size: 10px;
            color: #C9A84C;
            text-transform: uppercase;
            letter-spacing: 1.5px;
            margin-top: 2px;
          }
          .price-address {
            text-align: right;
          }
          .price {
            font-size: 26px;
            font-weight: 800;
            color: #C9A84C;
          }
          .address {
            font-size: 12px;
            color: #555;
            margin-top: 2px;
            font-weight: 600;
          }
          .hero-image-container {
            width: 100%;
            height: 320px;
            border-radius: 12px;
            overflow: hidden;
            margin-bottom: 12px;
            background: #f0f0f0;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .one-page .hero-image-container { height: 255px; }
          .hero-image {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
          }
          .gallery-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 10px;
            margin-bottom: 16px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .gallery-image {
            width: 100%;
            height: 95px;
            object-fit: cover;
            border-radius: 8px;
            background: #f0f0f0;
            display: block;
          }
          .two-page .gallery-grid { grid-template-columns: repeat(5, 1fr); }
          .two-page .gallery-image { height: 82px; }
          .cover-summary {
            margin: 14px 0 0;
            padding: 12px 14px;
            border-left: 3px solid #C9A84C;
            background: #fbfaf6;
            color: #4a4a4a;
            font-size: 10px;
            line-height: 1.5;
          }
          .cover-summary strong {
            display: block;
            color: #0F2040;
            font-size: 11px;
            margin-bottom: 3px;
          }
          .detail-title {
            border-bottom: 2px solid #0F2040;
            padding-bottom: 10px;
            margin-bottom: 18px;
          }
          .detail-title h1 {
            color: #0F2040;
            font-family: Georgia, serif;
            font-size: 22px;
            margin: 0 0 3px;
          }
          .detail-description {
            color: #3f4650;
            font-size: 11px;
            line-height: 1.65;
            white-space: pre-line;
            orphans: 3;
            widows: 3;
          }
          .detail-description.long { column-count: 2; column-gap: 28px; }
          .details-section {
            display: grid;
            grid-template-columns: 1.7fr 1.3fr;
            gap: 20px;
            margin-bottom: 16px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .description-container h2 {
            font-family: Georgia, serif;
            font-size: 18px;
            color: #0F2040;
            margin-top: 0;
            margin-bottom: 8px;
          }
          .description {
            font-size: 11px;
            line-height: 1.55;
            color: #4a4a4a;
          }
          .specs-grid {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 8px;
            background: #f8f9fa;
            padding: 12px;
            border-radius: 12px;
            border: 1px solid #eaeaea;
            height: fit-content;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .two-page .specs-grid { grid-template-columns: repeat(4, 1fr); }
          .two-page .agent-card { margin-top: auto; }
          .one-page-details {
            margin-top: 14px;
            columns: 2;
            column-gap: 20px;
          }
          .one-page-details h2 { column-span: all; }
          .spec-item {
            text-align: center;
            padding: 4px;
          }
          .spec-label {
            font-size: 8px;
            text-transform: uppercase;
            color: #888;
            font-weight: 700;
            letter-spacing: 0.5px;
          }
          .spec-value {
            font-size: 13px;
            font-weight: 800;
            color: #0F2040;
            margin-top: 1px;
          }
          .agent-card {
            border: 1px solid #eaeaea;
            border-radius: 14px;
            padding: 12px 16px;
            display: flex;
            align-items: center;
            gap: 14px;
            background: #ffffff;
            margin-top: 12px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .agent-photo {
            width: 55px;
            height: 55px;
            border-radius: 50%;
            object-fit: cover;
            border: 2px solid #C9A84C;
          }
          .agent-info h3 {
            margin: 0;
            font-size: 14px;
            color: #0F2040;
            font-weight: 700;
          }
          .agent-info p {
            margin: 2px 0 0 0;
            font-size: 11px;
            color: #666;
          }
          .agent-contact {
            margin-top: 4px !important;
            font-weight: 600;
            color: #0F2040 !important;
          }
          .footer-compliance {
            font-size: 8px;
            color: #999;
            text-align: center;
            margin-top: 14px;
            line-height: 1.35;
            border-top: 1px solid #eee;
            padding-top: 8px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          @media print {
            .no-print {
              display: none;
            }
          }
        
.equal-housing { width: 36px; height: auto; display: block; margin: 0 auto 5px; }
@media screen { body { background: #e9edf2; } .print-page { background: white; width: 8.5in; max-width: 100%; margin: 16px auto; box-shadow: 0 2px 10px #0002; } }
</style></head><body class="${layout}">
    <section class="print-page cover-page">
      <header class="header"><div class="logo-container">${logo ? `<img class="logo" src="${e(absolute(logo))}" alt="${e(company)}">` : ''}${company ? `<div class="company-name">${e(company)}</div>` : ''}</div>
        <div class="price-address">${listingPrice(listing) ? `<div class="price">${e(listingPrice(listing))}</div>` : ''}<div class="address">${e(address)}${place ? `<br>${e(place)}` : ''}</div></div></header>
      ${photos[0] ? `<div class="hero-image-container"><img class="hero-image" src="${e(photos[0])}" alt="${e(address)}"></div>` : ''}
      ${
        photos.length > 1
          ? `<div class="gallery-grid">${photos
              .slice(1, layout === 'two-page' ? 6 : 4)
              .map((photo) => `<img class="gallery-image" src="${e(photo)}" alt="Property photo">`)
              .join('')}</div>`
          : ''
      }
      ${facts.length ? specs : ''}
      ${description ? (layout === 'two-page' ? `<div class="cover-summary"><strong>About the property</strong>${e(createPrintExcerpt(description))} <span>Full details on page 2.</span></div>` : `<div class="one-page-details description-container"><h2>About the property</h2><div class="description">${e(description)}</div></div>`) : ''}
      ${agent.name || contact ? `<div class="agent-card">${agent.avatar ? `<img class="agent-photo" src="${e(absolute(agent.avatar))}" alt="${e(agent.name)}">` : ''}<div class="agent-info"><p>${branding?.presentingAgent ? 'Presented by' : 'Listing agent'}</p>${agent.name ? `<h3>${e(agent.name)}</h3>` : ''}${agent.license ? `<p>License ${e(agent.license)}</p>` : ''}${agent.brokerage ? `<p>${e(agent.brokerage)}</p>` : ''}${contact ? `<p class="agent-contact">${contact}</p>` : ''}</div></div>` : ''}
      ${compliance}
    </section>
    ${layout === 'two-page' ? `<section class="print-page detail-page"><div class="detail-title"><h1>${e(address)}</h1><div>${e(place)}</div></div>${description ? `<h2>About the property</h2><div class="detail-description ${description.length > 1800 ? 'long' : ''}">${e(description)}</div>` : ''}${compliance}</section>` : ''}
  </body></html>`
}
export function printListing(listing: ListingRecord, branding?: ListingBranding | null) {
  const popup = window.open('', '_blank')
  if (!popup) throw new Error('Allow pop-ups to print the property flyer.')
  popup.opener = null
  popup.document.write(listingFlyerHTML(listing, branding))
  popup.document.close()
  const ready = Array.from(popup.document.images).map((image) =>
    image.complete
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          image.onload = () => resolve()
          image.onerror = () => resolve()
        })
  )
  void Promise.all(ready).then(() => {
    popup.focus()
    popup.print()
  })
}
