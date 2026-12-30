/**
 * Multi-Channel Preview & Media Preflight Engine
 * Pure deterministic linter and formatting helpers shared across Composer & Runner UIs.
 *
 * Covers: iMessage, SMS/MMS, WhatsApp, Email, Social/Ads, and Print/QR.
 */
import type {
  CampaignCompliance,
  CampaignMediaAsset,
  DestinationVersion,
  LinkPreviewSnapshot,
} from './outreach-protocols'

export type PreviewChannel = 'imessage' | 'sms' | 'whatsapp' | 'email' | 'social' | 'print'
export type PreflightLevel = 'ok' | 'warn' | 'error'

export interface PreflightCheck {
  code: string
  level: PreflightLevel
  title: string
  detail: string
  remediation?: 'clean_smart_quotes' | 'convert_video_to_link' | 'move_url_to_end' | 'use_document_mode' | 'refresh_preview'
}

export interface SmsSegmentMetrics {
  encoding: 'GSM-7' | 'UCS-2'
  charCount: number
  unitCount: number
  segmentLimit: number
  segments: number
  hasSmartPunctuation: boolean
  nonGsmChars: string[]
}

export interface EmailMetrics {
  subjectLength: number
  preheaderLength: number
  estimatedHtmlBytes: number
  attachmentBytes: number
}

export interface ChannelPreflightReport {
  channel: PreviewChannel
  status: 'ready' | 'warn' | 'blocked'
  checks: PreflightCheck[]
  smsMetrics: SmsSegmentMetrics
  emailMetrics: EmailMetrics
  urlPosition: 'start' | 'end' | 'middle' | 'none'
  detectedUrl: string | null
  totalMediaBytes: number
}

// GSM 03.38 7-bit default alphabet + extension table
const GSM7_BASIC = new Set(
  Array.from(
    '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà',
  ),
)
const GSM7_EXTENDED = new Set(['^', '{', '}', '\\', '[', '~', ']', '|', '€', '\f'])
const SMART_PUNCTUATION_RE = /[\u2018\u2019\u201C\u201D\u2013\u2014\u2026\u00A0]/u

export function analyzeSmsSegments(text: string): SmsSegmentMetrics {
  if (!text) {
    return {
      encoding: 'GSM-7',
      charCount: 0,
      unitCount: 0,
      segmentLimit: 160,
      segments: 0,
      hasSmartPunctuation: false,
      nonGsmChars: [],
    }
  }

  let septets = 0
  const nonGsm: string[] = []
  const seenNonGsm = new Set<string>()
  const chars = Array.from(text)

  for (const ch of chars) {
    if (GSM7_BASIC.has(ch)) {
      septets += 1
    } else if (GSM7_EXTENDED.has(ch)) {
      septets += 2
    } else {
      if (!seenNonGsm.has(ch)) {
        seenNonGsm.add(ch)
        nonGsm.push(ch)
      }
    }
  }

  const hasSmartPunctuation = SMART_PUNCTUATION_RE.test(text)
  if (nonGsm.length === 0) {
    const segments = septets <= 160 ? 1 : Math.ceil(septets / 153)
    return {
      encoding: 'GSM-7',
      charCount: chars.length,
      unitCount: septets,
      segmentLimit: segments <= 1 ? 160 : 153,
      segments,
      hasSmartPunctuation,
      nonGsmChars: [],
    }
  }

  // UCS-2 counts UTF-16 code units (emojis outside BMP count as 2 code units)
  const utf16Units = text.length
  const segments = utf16Units <= 70 ? 1 : Math.ceil(utf16Units / 67)
  return {
    encoding: 'UCS-2',
    charCount: chars.length,
    unitCount: utf16Units,
    segmentLimit: segments <= 1 ? 70 : 67,
    segments,
    hasSmartPunctuation,
    nonGsmChars: nonGsm.slice(0, 8),
  }
}

export function cleanSmartPunctuation(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
}

export function extractFirstUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>()]+/i)
  if (!match) return null
  return match[0].replace(/[.,!?;:]+$/, '')
}

export function urlPositionInMessage(text: string, url: string | null): 'start' | 'end' | 'middle' | 'none' {
  if (!url) return 'none'
  const trimmed = text.trim()
  if (!trimmed) return 'none'
  const idx = trimmed.indexOf(url)
  if (idx === -1) return 'none'
  if (idx === 0) return 'start'
  if (idx + url.length >= trimmed.length - 1) return 'end'
  return 'middle'
}

export function moveUrlToEnd(text: string, url: string): string {
  const stripped = text.replace(url, '').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
  return stripped ? `${stripped}\n\n${url}` : url
}

export type WhatsAppSpan = { type: 'text' | 'bold' | 'italic' | 'strike' | 'code' | 'link'; value: string }

/**
 * Safely tokenizes WhatsApp inline markdown (*bold*, _italic_, ~strike~, `code`, URLs)
 * without HTML injection.
 */
export function parseWhatsAppFormatting(text: string): WhatsAppSpan[] {
  const spans: WhatsAppSpan[] = []
  const re = /(https?:\/\/[^\s<>()]+)|(\*[^*\n]+\*)|(_[^_\n]+_)|(~[^~\n]+~)|(`[^`\n]+`)/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIndex) {
      spans.push({ type: 'text', value: text.slice(lastIndex, match.index) })
    }
    if (match[1]) spans.push({ type: 'link', value: match[1] })
    else if (match[2]) spans.push({ type: 'bold', value: match[2].slice(1, -1) })
    else if (match[3]) spans.push({ type: 'italic', value: match[3].slice(1, -1) })
    else if (match[4]) spans.push({ type: 'strike', value: match[4].slice(1, -1) })
    else if (match[5]) spans.push({ type: 'code', value: match[5].slice(1, -1) })
    lastIndex = re.lastIndex
  }
  if (lastIndex < text.length) {
    spans.push({ type: 'text', value: text.slice(lastIndex) })
  }
  return spans
}

export function formatByteSize(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes)) return 'Unknown size'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export interface PreflightInput {
  channel: PreviewChannel
  text: string
  subject?: string
  preheader?: string
  linkUrl?: string | null
  linkPreview?: LinkPreviewSnapshot | null
  mediaAssets?: CampaignMediaAsset[]
  destination?: DestinationVersion
  compliance?: CampaignCompliance
}

export function evaluateChannelPreflight(input: PreflightInput): ChannelPreflightReport {
  const checks: PreflightCheck[] = []
  const text = input.text || ''
  const subject = (input.subject || '').trim()
  const preheader = (input.preheader || '').trim()
  const media = input.mediaAssets || []
  const detectedUrl = input.linkUrl?.trim() || extractFirstUrl(text)
  const urlPos = urlPositionInMessage(text, detectedUrl)
  const smsMetrics = analyzeSmsSegments(text)
  const totalMediaBytes = media.reduce((sum, m) => sum + (m.bytes || 0), 0)
  const estimatedHtmlBytes = new TextEncoder().encode(text).length + 3400 // base HTML shell estimate
  const emailMetrics: EmailMetrics = {
    subjectLength: subject.length,
    preheaderLength: preheader.length,
    estimatedHtmlBytes,
    attachmentBytes: totalMediaBytes,
  }

  const images = media.filter((m) => m.kind === 'image')
  const videos = media.filter((m) => m.kind === 'video')
  const preview = input.linkPreview || null

  // ── Shared Link & Publication Authority Checks ───────────────────────────
  if (detectedUrl) {
    if (!preview) {
      checks.push({
        code: 'link_not_inspected',
        level: 'warn',
        title: 'Link preview not verified yet',
        detail: 'Run Inspect Link so you can verify the exact thumbnail, title, and file size recipients will see.',
        remediation: 'refresh_preview',
      })
    } else {
      if (preview.internalAuthority === 'unpublished' || preview.internalAuthority === 'expired') {
        checks.push({
          code: 'internal_authority_blocked',
          level: 'error',
          title: 'Unpublished or expired brokerage link',
          detail:
            'This Prime America page is not publicly published or its marketing authority is inactive. Recipients would hit a blocked page.',
        })
      } else if (preview.httpStatus >= 400 || preview.error) {
        checks.push({
          code: 'link_unreachable',
          level: 'error',
          title: `Link returned ${preview.httpStatus || 'an error'}`,
          detail: preview.error || 'Verify the URL is public and does not require sign-in before sharing.',
          remediation: 'refresh_preview',
        })
      } else {
        checks.push({
          code: 'link_live',
          level: 'ok',
          title: 'Link responds cleanly',
          detail: preview.title ? `Preview title: "${preview.title}"` : 'Page loaded cleanly.',
        })
      }
    }
  }

  // ── Channel-Specific Preflight Checks ────────────────────────────────────
  if (input.channel === 'imessage') {
    if (detectedUrl && urlPos === 'middle') {
      checks.push({
        code: 'imessage_url_middle',
        level: 'warn',
        title: 'URL is in the middle of the message',
        detail: 'Apple Messages renders rich link cards most reliably when the URL sits at the very start or end.',
        remediation: 'move_url_to_end',
      })
    }
    if (preview?.imageUrl) {
      if (preview.imageWidth != null && preview.imageWidth < 900) {
        checks.push({
          code: 'imessage_og_small',
          level: 'warn',
          title: `Link image is ${preview.imageWidth}px wide`,
          detail: 'Apple recommends at least 900px width (1200×630 ideal) so link cards stay sharp on Retina iPhones.',
        })
      }
      if (preview.imageBytes != null && preview.imageBytes > 1024 * 1024) {
        checks.push({
          code: 'imessage_og_heavy',
          level: 'warn',
          title: `Link thumbnail is ${formatByteSize(preview.imageBytes)}`,
          detail: 'Keep og:image under 1 MB (ideally < 300 KB) so iPhones generate the preview card instantly.',
        })
      }
    }
    for (const img of images) {
      if (img.bytes && img.bytes > 10 * 1024 * 1024) {
        checks.push({
          code: 'imessage_img_large',
          level: 'warn',
          title: `${img.name} is ${formatByteSize(img.bytes)}`,
          detail: 'Large images (> 10 MB) slow down handoff and fall back poorly if the recipient switches to SMS/MMS.',
        })
      }
    }
    for (const vid of videos) {
      if (vid.bytes && vid.bytes > 25 * 1024 * 1024) {
        checks.push({
          code: 'imessage_vid_large',
          level: 'warn',
          title: `Video "${vid.name}" is ${formatByteSize(vid.bytes)}`,
          detail: 'Large videos (> 25 MB) stall on cellular networks. Share a hosted property tour or video link instead.',
          remediation: 'convert_video_to_link',
        })
      }
    }
  }

  if (input.channel === 'sms') {
    if (!text.trim()) {
      checks.push({ code: 'sms_empty', level: 'error', title: 'Message text is empty', detail: 'Enter a message body before sending.' })
    } else if (smsMetrics.encoding === 'UCS-2') {
      checks.push({
        code: 'sms_ucs2_segments',
        level: 'warn',
        title: `Unicode SMS (${smsMetrics.segments} segments, 70 chars/segment)`,
        detail: smsMetrics.hasSmartPunctuation
          ? `Smart quotes or special symbols (${smsMetrics.nonGsmChars.join(' ')}) cut segment capacity from 160 to 70 chars.`
          : `Emoji or non-GSM characters (${smsMetrics.nonGsmChars.join(' ')}) cut segment capacity from 160 to 70 chars.`,
        remediation: smsMetrics.hasSmartPunctuation ? 'clean_smart_quotes' : undefined,
      })
    } else if (smsMetrics.segments > 2) {
      checks.push({
        code: 'sms_long',
        level: 'warn',
        title: `Long SMS (${smsMetrics.segments} segments, ${smsMetrics.unitCount} chars)`,
        detail: 'Messages over 2 segments (306 chars) cost more on carrier plans and get split out of order on older phones.',
      })
    } else {
      checks.push({
        code: 'sms_segments_ok',
        level: 'ok',
        title: `Clean GSM-7 SMS (${smsMetrics.segments} segment${smsMetrics.segments === 1 ? '' : 's'})`,
        detail: `${smsMetrics.unitCount} / ${smsMetrics.segmentLimit} characters.`,
      })
    }

    for (const img of images) {
      if (img.bytes && img.bytes > 1024 * 1024) {
        checks.push({
          code: 'mms_img_exceeds_carrier',
          level: 'error',
          title: `MMS image exceeds 1 MB (${formatByteSize(img.bytes)})`,
          detail: 'AT&T and Verizon reject or heavily degrade MMS attachments over 1 MB. Compress under 600 KB or send as link.',
        })
      } else if (img.bytes && img.bytes > 600 * 1024) {
        checks.push({
          code: 'mms_img_heavy',
          level: 'warn',
          title: `MMS image is ${formatByteSize(img.bytes)} (> 600 KB)`,
          detail: 'Keep MMS flyers under 600 KB (≤ 800×800 JPEG) for reliable cross-carrier delivery.',
        })
      }
    }

    for (const vid of videos) {
      if (input.destination?.attachmentMode !== 'hosted_link' && (!vid.bytes || vid.bytes > 1024 * 1024)) {
        checks.push({
          code: 'mms_video_unsupported',
          level: 'error',
          title: `Carrier MMS cannot reliably send video (${formatByteSize(vid.bytes)})`,
          detail: 'Standard MMS caps video around 1 MB and crushes quality. Switch to a hosted video/tour link card instead.',
          remediation: 'convert_video_to_link',
        })
      }
    }
  }

  if (input.channel === 'whatsapp') {
    if (preview) {
      if (!preview.imageUrl) {
        checks.push({
          code: 'wa_missing_og_image',
          level: 'warn',
          title: 'Link has no og:image thumbnail',
          detail: 'WhatsApp will display a text-only link card without a property photo.',
        })
      } else {
        const mime = (preview.imageMime || '').toLowerCase()
        if (mime.includes('svg') || mime.includes('gif')) {
          checks.push({
            code: 'wa_og_format_invalid',
            level: 'error',
            title: `Unsupported WhatsApp preview image (${mime})`,
            detail: 'WhatsApp drops SVG and GIF link previews. Serve a JPEG or PNG (1200×630) instead.',
          })
        }
        if (preview.imageBytes != null && preview.imageBytes > 600 * 1024) {
          checks.push({
            code: 'wa_og_too_large',
            level: 'error',
            title: `WhatsApp will drop this thumbnail (${formatByteSize(preview.imageBytes)} > 600 KB)`,
            detail: 'WhatsApp enforces a strict 600 KB ceiling on og:image (target < 300 KB JPEG, 1200×630).',
          })
        } else if (preview.imageBytes != null && preview.imageBytes > 300 * 1024) {
          checks.push({
            code: 'wa_og_borderline',
            level: 'warn',
            title: `Link thumbnail is ${formatByteSize(preview.imageBytes)}`,
            detail: 'Under WhatsApp’s 600 KB limit, but compressing under 300 KB improves mobile card loading.',
          })
        }
        if (preview.imageWidth != null && preview.imageWidth < 300) {
          checks.push({
            code: 'wa_og_too_narrow',
            level: 'error',
            title: `Thumbnail width (${preview.imageWidth}px) is under 300px`,
            detail: 'WhatsApp needs at least 300px width (1200×630 ideal) to display a full-width rich link card.',
          })
        }
      }
    }

    for (const img of images) {
      if (img.bytes && img.bytes > 16 * 1024 * 1024) {
        checks.push({
          code: 'wa_img_too_large',
          level: 'error',
          title: `Image "${img.name}" exceeds 16 MB (${formatByteSize(img.bytes)})`,
          detail: 'WhatsApp rejects inline images over 16 MB (5 MB via Cloud API). Compress or send as Document.',
          remediation: 'use_document_mode',
        })
      } else if (img.bytes && img.bytes > 5 * 1024 * 1024) {
        checks.push({
          code: 'wa_img_api_warn',
          level: 'warn',
          title: `Image "${img.name}" is ${formatByteSize(img.bytes)} (> 5 MB)`,
          detail: 'Works in the WhatsApp phone app (≤ 16 MB) but exceeds the 5 MB Cloud API limit.',
        })
      }
    }

    for (const vid of videos) {
      const isMp4 = (vid.mime || '').toLowerCase().includes('mp4') || vid.name.toLowerCase().endsWith('.mp4')
      if (!isMp4) {
        checks.push({
          code: 'wa_video_codec',
          level: 'warn',
          title: `Video "${vid.name}" may not be H.264 MP4`,
          detail: 'WhatsApp inline playback requires MP4 (H.264 video + AAC audio).',
        })
      }
      if (vid.bytes && vid.bytes > 16 * 1024 * 1024) {
        if (input.destination?.attachmentMode === 'document') {
          checks.push({
            code: 'wa_video_doc_ok',
            level: 'ok',
            title: `Document mode selected (${formatByteSize(vid.bytes)})`,
            detail: 'Sending as a WhatsApp Document preserves full quality up to 100 MB (2 GB in app).',
          })
        } else {
          checks.push({
            code: 'wa_video_inline_cap',
            level: 'warn',
            title: `Video "${vid.name}" exceeds 16 MB inline limit (${formatByteSize(vid.bytes)})`,
            detail: 'WhatsApp inline video caps at 16 MB. Switch to Document mode or send a hosted video tour link.',
            remediation: 'use_document_mode',
          })
        }
      }
    }
  }

  if (input.channel === 'email') {
    if (!subject) {
      checks.push({ code: 'email_no_subject', level: 'error', title: 'Missing email subject', detail: 'Add a clear subject line before launching.' })
    } else if (subject.length > 50) {
      checks.push({
        code: 'email_subject_long',
        level: 'warn',
        title: `Subject is ${subject.length} chars (mobile cuts off around 45–50)`,
        detail: 'Put the property address or hook in the first 45 characters.',
      })
    } else {
      checks.push({ code: 'email_subject_ok', level: 'ok', title: `Mobile-friendly subject (${subject.length} chars)`, detail: 'Fits cleanly in iPhone Mail and Gmail previews.' })
    }

    if (preheader.length > 90) {
      checks.push({
        code: 'email_preheader_long',
        level: 'warn',
        title: `Preheader is ${preheader.length} chars`,
        detail: 'Keep inbox preview text under 90 characters so it does not truncate mid-thought.',
      })
    }

    if (estimatedHtmlBytes > 102 * 1024) {
      checks.push({
        code: 'email_gmail_clip',
        level: 'error',
        title: `Email body exceeds Gmail 102 KB clip limit (${formatByteSize(estimatedHtmlBytes)})`,
        detail: 'Gmail truncates emails over 102 KB behind "[Message clipped]". Trim content or host long brochures as links.',
      })
    }

    if (videos.length > 0 && input.destination?.attachmentMode !== 'hosted_link') {
      checks.push({
        code: 'email_video_poster',
        level: 'warn',
        title: 'Email clients block inline HTML5 video',
        detail: 'Use a clickable poster thumbnail with a Play overlay linking to forsale.tours, YouTube, or Vimeo.',
        remediation: 'convert_video_to_link',
      })
    }

    if (totalMediaBytes > 10 * 1024 * 1024) {
      checks.push({
        code: 'email_attachments_heavy',
        level: 'warn',
        title: `Attachments total ${formatByteSize(totalMediaBytes)} (> 10 MB)`,
        detail: 'Many corporate mail servers bounce messages above 10 MB. Link to your R2 / Listing Document Vault instead.',
      })
    }
  }

  if (input.channel === 'social') {
    if (text.length > 125) {
      checks.push({
        code: 'social_caption_fold',
        level: 'ok',
        title: 'Caption crosses the 125-char mobile fold',
        detail: 'Lead with your strongest hook in the first 2 lines before "...more".',
      })
    }
    if (!media.length && !preview?.imageUrl) {
      checks.push({
        code: 'social_no_media',
        level: 'warn',
        title: 'No visual creative attached',
        detail: 'Attach a Canva flyer, listing photo, or MP4 reel (1:1, 4:5, or 9:16) for social/ad placements.',
      })
    }
    if (!input.compliance?.brokerageNameIncluded || !input.compliance?.fairHousingChecked) {
      checks.push({
        code: 'social_ny_compliance',
        level: 'warn',
        title: 'NY Real Estate Advertising Checklist incomplete',
        detail: 'Confirm brokerage name ("Prime America Real Estate"), licensed title, and Fair Housing compliance before posting ads.',
      })
    }
  }

  if (input.channel === 'print') {
    if (detectedUrl && !detectedUrl.startsWith('https://')) {
      checks.push({
        code: 'print_qr_https',
        level: 'error',
        title: 'QR landing link must use HTTPS',
        detail: 'Print flyers and postcards should always point to a permanent, public HTTPS landing page.',
      })
    }
    for (const img of images) {
      if (img.width && img.width < 1500) {
        checks.push({
          code: 'print_low_res',
          level: 'warn',
          title: `Image "${img.name}" is ${img.width}px wide`,
          detail: 'Print postcards and flyers look crispest at 1500px+ (300 DPI).',
        })
      }
    }
  }

  const hasError = checks.some((c) => c.level === 'error')
  const hasWarn = checks.some((c) => c.level === 'warn')
  return {
    channel: input.channel,
    status: hasError ? 'blocked' : hasWarn ? 'warn' : 'ready',
    checks,
    smsMetrics,
    emailMetrics,
    urlPosition: urlPos,
    detectedUrl,
    totalMediaBytes,
  }
}
