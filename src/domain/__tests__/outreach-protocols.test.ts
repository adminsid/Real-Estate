import { describe, expect, it } from 'vitest'
import {
  BROKERAGE_SEED_PROTOCOLS,
  appendUtmParams,
  channelHandoffLink,
  resolveProtocolAction,
  validateProtocolSpec,
} from '../outreach-protocols'
import {
  analyzeSmsSegments,
  cleanSmartPunctuation,
  evaluateChannelPreflight,
  moveUrlToEnd,
  parseWhatsAppFormatting,
} from '../outreach-preview'

describe('External Action Protocols (WAP v1) & Channel Bindings', () => {
  const sampleContact = {
    name: 'Jordan SecretClient',
    firstName: 'Jordan',
    lastName: 'SecretClient',
    phone: '+1 (212) 555-0198',
    email: 'jordan.secret@example.test',
    notes: 'Prefers penthouse over $4M',
  }

  it('strictly blocks client PII from reaching external browser LLMs and Canva protocols', () => {
    const chatgpt = BROKERAGE_SEED_PROTOCOLS.find((p) => p.slug === 'llm_chatgpt')!
    const canva = BROKERAGE_SEED_PROTOCOLS.find((p) => p.slug === 'creative_canva')!

    const llmRes = resolveProtocolAction(
      {
        category: chatgpt.category,
        mode: chatgpt.mode,
        piiPolicy: chatgpt.piiPolicy,
        channelKey: chatgpt.channelKey,
        spec: chatgpt.spec,
      },
      {
        person: sampleContact,
        listing: { address: '420 Park Ave', price: '$1,250,000', url: 'https://forsale.tours/420park' },
        agent: { name: 'Gobinda Lama', phone: '212-555-0100' },
        tenant: { name: 'Prime America Real Estate' },
        campaign: {
          title: 'Open House Sunday',
          message: 'Call jordan.secret@example.test or +1 (212) 555-0198',
          link: 'https://forsale.tours/420park',
        },
      },
    )

    expect(llmRes.ok).toBe(true)
    expect(llmRes.url).toContain('https://chatgpt.com/?q=')
    const decoded = decodeURIComponent(llmRes.url)
    expect(decoded).toContain('{{first_name}}')
    expect(decoded).not.toContain('Jordan')
    expect(decoded).not.toContain('SecretClient')
    expect(decoded).not.toContain('2125550198')
    expect(decoded).not.toContain('jordan.secret@example.test')

    const canvaRes = resolveProtocolAction(
      {
        category: canva.category,
        mode: canva.mode,
        piiPolicy: canva.piiPolicy,
        channelKey: canva.channelKey,
        spec: canva.spec,
      },
      {
        person: sampleContact,
        listing: { address: '420 Park Ave', price: '$1,250,000' },
        asset: { canvaLink: 'https://www.canva.com/design/DAF123/edit' },
        campaign: {
          title: 'Just Listed',
          message: 'Reach Jordan at jordan.secret@example.test',
          link: 'https://forsale.tours/420park',
        },
      },
    )
    expect(canvaRes.ok).toBe(true)
    expect(canvaRes.url).toBe('https://www.canva.com/design/DAF123/edit')
    expect(canvaRes.clipboardText).not.toContain('jordan.secret@example.test')
    expect(canvaRes.piiRedacted).toBe(true)
  })

  it('rejects unsafe schemes, wildcards, IP literals, and recipient_only on external AI/creative tools', () => {
    expect(
      validateProtocolSpec(
        { urlTemplate: 'javascript:alert(1)', allowedSchemes: ['https'], allowedHosts: ['chatgpt.com'] },
        'ai_assist',
        'uri_template',
        'forbid_client_pii',
      ).ok,
    ).toBe(false)

    expect(
      validateProtocolSpec(
        { urlTemplate: 'https://chatgpt.com/?q={{prompt}}', allowedSchemes: ['https'], allowedHosts: ['chatgpt.com'] },
        'ai_assist',
        'uri_template',
        'recipient_only',
      ).ok,
    ).toBe(false)

    expect(
      validateProtocolSpec(
        { urlTemplate: 'https://169.254.169.254/', allowedSchemes: ['https'], allowedHosts: ['169.254.169.254'] },
        'research',
        'uri_template',
        'forbid_client_pii',
      ).ok,
    ).toBe(false)

    expect(
      validateProtocolSpec(
        { urlTemplate: 'https://evil.com/', allowedSchemes: ['https'], allowedHosts: ['*.canva.com'] },
        'creative',
        'clipboard_open',
        'forbid_client_pii',
      ).ok,
    ).toBe(false)
  })

  it('builds OS-aware SMS, WhatsApp wa.me, and single-recipient mailto links while honoring restrictions', () => {
    const contact = { phone: '(212) 555-0198', email: 'buyer+vip@example.test', restricted: ['whatsapp'] }

    expect(channelHandoffLink(contact, 'sms', { body: 'Hi Alex' }, 'ios')).toBe('sms:2125550198&body=Hi%20Alex')
    expect(channelHandoffLink(contact, 'sms', { body: 'Hi Alex' }, 'android')).toBe('sms:2125550198?body=Hi%20Alex')
    expect(channelHandoffLink(contact, 'whatsapp', { body: 'Hi Alex' })).toBe('')

    const waOpen = { phone: '(212) 555-0198', restricted: ['sms'] }
    expect(channelHandoffLink(waOpen, 'sms', { body: 'Hi' })).toBe('')
    expect(channelHandoffLink(waOpen, 'whatsapp', { body: 'Hi Alex' })).toBe(
      'https://wa.me/12125550198?text=Hi%20Alex',
    )

    expect(
      channelHandoffLink(contact, 'email', { subject: 'Open House', body: 'Sunday 1-3pm' }),
    ).toBe('mailto:buyer%2Bvip@example.test?subject=Open%20House&body=Sunday%201-3pm')

    // Reject multi-recipient / header injection
    expect(channelHandoffLink({ email: 'a@test.com,b@test.com' }, 'email', { subject: 'x' })).toBe('')
    expect(channelHandoffLink({ phone: '+12125550100;+12125550101' }, 'sms', { body: 'x' })).toBe('')
  })

  it('appends clean UTM attribution parameters without corrupting existing queries', () => {
    expect(
      appendUtmParams('https://forsale.tours/420park?ref=agent', {
        source: 'whatsapp',
        medium: 'outreach',
        campaign: 'spring_oh',
      }),
    ).toBe('https://forsale.tours/420park?ref=agent&utm_source=whatsapp&utm_medium=outreach&utm_campaign=spring_oh')
  })
})

describe('Multi-Channel Preview & Media Preflight Engine', () => {
  it('computes GSM-7 vs UCS-2 SMS segments accurately and fixes smart punctuation', () => {
    const plain = 'a'.repeat(160)
    expect(analyzeSmsSegments(plain)).toMatchObject({ encoding: 'GSM-7', segments: 1, unitCount: 160 })

    const plain2 = 'a'.repeat(161)
    expect(analyzeSmsSegments(plain2)).toMatchObject({ encoding: 'GSM-7', segments: 2, unitCount: 161 })

    const smart = 'Don\u2019t miss Sunday\u2019s open house \u2014 75 chars total '.padEnd(75, 'x')
    const smartRes = analyzeSmsSegments(smart)
    expect(smartRes.encoding).toBe('UCS-2')
    expect(smartRes.segments).toBe(2)
    expect(smartRes.hasSmartPunctuation).toBe(true)

    const cleaned = cleanSmartPunctuation(smart)
    expect(analyzeSmsSegments(cleaned)).toMatchObject({ encoding: 'GSM-7', segments: 1, hasSmartPunctuation: false })
  })

  it('flags WhatsApp 600 KB og:image drops, SVG/GIF previews, and 16 MB inline video caps', () => {
    const report = evaluateChannelPreflight({
      channel: 'whatsapp',
      text: '*Just Listed!* Check out https://forsale.tours/420park',
      linkUrl: 'https://forsale.tours/420park',
      linkPreview: {
        url: 'https://forsale.tours/420park',
        canonicalUrl: 'https://forsale.tours/420park',
        httpStatus: 200,
        title: '420 Park Ave',
        description: 'Luxury Condo',
        siteName: 'forsale.tours',
        imageUrl: 'https://forsale.tours/img.jpg',
        imageMime: 'image/svg+xml',
        imageBytes: 850 * 1024,
        imageWidth: 250,
        imageHeight: 200,
        videoUrl: null,
        twitterCard: 'summary_large_image',
        internalDomain: true,
        internalAuthority: 'verified_public',
        fetchedAt: new Date().toISOString(),
      },
      mediaAssets: [
        {
          id: 'v1',
          name: 'walkthrough.mp4',
          kind: 'video',
          mime: 'video/mp4',
          bytes: 24 * 1024 * 1024,
          url: '/api/campaigns/media/t1/c1/v1.mp4',
        },
      ],
    })

    expect(report.status).toBe('blocked')
    const codes = report.checks.map((c) => c.code)
    expect(codes).toContain('wa_og_too_large')
    expect(codes).toContain('wa_og_too_narrow')
    expect(codes).toContain('wa_og_format_invalid')
    expect(codes).toContain('wa_video_inline_cap')

    // Document mode clears the 16 MB inline video warning
    const docReport = evaluateChannelPreflight({
      channel: 'whatsapp',
      text: 'Walkthrough video attached',
      destination: { attachmentMode: 'document' },
      mediaAssets: [
        {
          id: 'v1',
          name: 'walkthrough.mp4',
          kind: 'video',
          mime: 'video/mp4',
          bytes: 24 * 1024 * 1024,
          url: '/api/campaigns/media/t1/c1/v1.mp4',
        },
      ],
    })
    expect(docReport.checks.some((c) => c.code === 'wa_video_doc_ok')).toBe(true)
  })

  it('flags MMS video/image carrier limits, iMessage mid-URL placement, Email Gmail clipping, and unpublished links', () => {
    const smsReport = evaluateChannelPreflight({
      channel: 'sms',
      text: 'Tour our new listing!',
      mediaAssets: [
        { id: 'i1', name: 'flyer.png', kind: 'image', mime: 'image/png', bytes: 1.5 * 1024 * 1024, url: '/x.png' },
        { id: 'v1', name: 'tour.mp4', kind: 'video', mime: 'video/mp4', bytes: 3 * 1024 * 1024, url: '/x.mp4' },
      ],
    })
    expect(smsReport.status).toBe('blocked')
    expect(smsReport.checks.map((c) => c.code)).toEqual(
      expect.arrayContaining(['mms_img_exceeds_carrier', 'mms_video_unsupported']),
    )

    const imsg = evaluateChannelPreflight({
      channel: 'imessage',
      text: 'Look at https://forsale.tours/420park before Sunday open house!',
      linkUrl: 'https://forsale.tours/420park',
      linkPreview: {
        url: 'https://forsale.tours/420park',
        canonicalUrl: 'https://forsale.tours/420park',
        httpStatus: 403,
        title: 'Private Draft',
        description: '',
        siteName: 'forsale.tours',
        imageUrl: null,
        imageMime: null,
        imageBytes: null,
        imageWidth: null,
        imageHeight: null,
        videoUrl: null,
        twitterCard: null,
        internalDomain: true,
        internalAuthority: 'unpublished',
        fetchedAt: new Date().toISOString(),
      },
    })
    expect(imsg.status).toBe('blocked')
    expect(imsg.checks.map((c) => c.code)).toEqual(
      expect.arrayContaining(['internal_authority_blocked', 'imessage_url_middle']),
    )
    expect(moveUrlToEnd('Look at https://forsale.tours/420park before Sunday!', 'https://forsale.tours/420park')).toBe(
      'Look at before Sunday!\n\nhttps://forsale.tours/420park',
    )

    const emailReport = evaluateChannelPreflight({
      channel: 'email',
      subject: 'A'.repeat(60),
      text: 'x'.repeat(105 * 1024),
      mediaAssets: [{ id: 'v1', name: 'tour.mp4', kind: 'video', mime: 'video/mp4', bytes: 2 * 1024 * 1024, url: '/v.mp4' }],
    })
    expect(emailReport.status).toBe('blocked')
    expect(emailReport.checks.map((c) => c.code)).toEqual(
      expect.arrayContaining(['email_subject_long', 'email_gmail_clip', 'email_video_poster']),
    )
  })

  it('safely tokenizes WhatsApp formatting without HTML injection', () => {
    const spans = parseWhatsAppFormatting('Hi *Alex*, _see_ ~old~ https://forsale.tours/a')
    expect(spans).toEqual([
      { type: 'text', value: 'Hi ' },
      { type: 'bold', value: 'Alex' },
      { type: 'text', value: ', ' },
      { type: 'italic', value: 'see' },
      { type: 'text', value: ' ' },
      { type: 'strike', value: 'old' },
      { type: 'text', value: ' ' },
      { type: 'link', value: 'https://forsale.tours/a' },
    ])
  })
})
