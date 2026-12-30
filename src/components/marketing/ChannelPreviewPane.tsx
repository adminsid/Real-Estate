import { useMemo } from 'react'
import qrcode from 'qrcode-generator'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Mail,
  MessageCircle,
  MessageSquare,
  Play,
  Printer,
  Share2,
  Smartphone,
  Sparkles,
} from 'lucide-react'
import type {
  CampaignCompliance,
  CampaignMediaAsset,
  DestinationVersion,
  LinkPreviewSnapshot,
} from '@/domain/outreach-protocols'
import {
  evaluateChannelPreflight,
  formatByteSize,
  parseWhatsAppFormatting,
  type PreflightCheck,
  type PreviewChannel,
} from '@/domain/outreach-preview'

const CHANNELS: { id: PreviewChannel; label: string; icon: typeof MessageSquare }[] = [
  { id: 'imessage', label: 'iMessage', icon: Smartphone },
  { id: 'sms', label: 'SMS / MMS', icon: MessageSquare },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { id: 'email', label: 'Email', icon: Mail },
  { id: 'social', label: 'Social / Ads', icon: Share2 },
  { id: 'print', label: 'Print / QR', icon: Printer },
]

export interface ChannelPreviewPaneProps {
  channel: PreviewChannel
  onChannelChange?: (channel: PreviewChannel) => void
  text: string
  subject?: string
  preheader?: string
  linkUrl?: string | null
  linkPreview?: LinkPreviewSnapshot | null
  mediaAssets?: CampaignMediaAsset[]
  destination?: DestinationVersion
  compliance?: CampaignCompliance
  senderName?: string
  recipientName?: string
  compact?: boolean
  onRemediate?: (remediation: NonNullable<PreflightCheck['remediation']>) => void
}

function makeQrSvg(url: string): string {
  if (!url) return ''
  try {
    const qr = qrcode(0, 'M')
    qr.addData(url)
    qr.make()
    return qr.createDataURL(4, 2)
  } catch {
    return ''
  }
}

export function ChannelPreviewPane({
  channel,
  onChannelChange,
  text,
  subject = '',
  preheader = '',
  linkUrl = null,
  linkPreview = null,
  mediaAssets = [],
  destination,
  compliance,
  senderName = 'Prime America Agent',
  recipientName = 'Alex Sample',
  compact = false,
  onRemediate,
}: ChannelPreviewPaneProps) {
  const reports = useMemo(() => {
    const map = {} as Record<PreviewChannel, ReturnType<typeof evaluateChannelPreflight>>
    for (const ch of CHANNELS) {
      map[ch.id] = evaluateChannelPreflight({
        channel: ch.id,
        text,
        subject,
        preheader,
        linkUrl,
        linkPreview,
        mediaAssets,
        destination: ch.id === channel ? destination : undefined,
        compliance,
      })
    }
    return map
  }, [channel, text, subject, preheader, linkUrl, linkPreview, mediaAssets, destination, compliance])

  const report = reports[channel]
  const waSpans = useMemo(() => parseWhatsAppFormatting(text), [text])
  const qrDataUrl = useMemo(
    () => (channel === 'print' && report.detectedUrl ? makeQrSvg(report.detectedUrl) : ''),
    [channel, report.detectedUrl],
  )

  const primaryImage =
    mediaAssets.find((m) => m.kind === 'image')?.url || linkPreview?.imageUrl || null
  const primaryVideo = mediaAssets.find((m) => m.kind === 'video') || null
  const waImageDropped =
    channel === 'whatsapp' &&
    !!linkPreview?.imageUrl &&
    ((linkPreview.imageBytes != null && linkPreview.imageBytes > 600 * 1024) ||
      (linkPreview.imageWidth != null && linkPreview.imageWidth < 300) ||
      /svg|gif/i.test(linkPreview.imageMime || ''))

  const remediationLabel: Record<NonNullable<PreflightCheck['remediation']>, string> = {
    clean_smart_quotes: 'Clean smart quotes',
    convert_video_to_link: 'Use hosted link card',
    move_url_to_end: 'Move URL to end',
    use_document_mode: 'Use Document mode',
    refresh_preview: 'Inspect link',
  }

  return (
    <div className="rounded-2xl border border-gray-200 bg-white shadow-card overflow-hidden">
      {/* Channel Tabs */}
      <div className="border-b border-gray-100 bg-gray-50/70 px-3 py-2">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
            Live Channel Preview &amp; Preflight
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              report.status === 'blocked'
                ? 'bg-red-100 text-red-700'
                : report.status === 'warn'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-700'
            }`}
          >
            {report.status === 'blocked' ? (
              <AlertCircle className="h-3 w-3" />
            ) : report.status === 'warn' ? (
              <AlertTriangle className="h-3 w-3" />
            ) : (
              <CheckCircle2 className="h-3 w-3" />
            )}
            {report.status === 'blocked' ? 'Action needed' : report.status === 'warn' ? 'Warnings' : 'Ready'}
          </span>
        </div>
        {onChannelChange && (
          <div className="flex flex-wrap gap-1">
            {CHANNELS.map((c) => {
              const st = reports[c.id].status
              const active = channel === c.id
              const Icon = c.icon
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onChannelChange(c.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-brand-navy text-white'
                      : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {c.label}
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      st === 'blocked'
                        ? 'bg-red-500'
                        : st === 'warn'
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                    }`}
                  />
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* Device Simulator Canvas */}
      <div className={compact ? 'p-3 bg-slate-50/70' : 'p-4 bg-slate-50/70'}>
        {/* iMessage Preview */}
        {channel === 'imessage' && (
          <div className="mx-auto max-w-sm rounded-3xl border border-gray-200 bg-white p-3.5 shadow-sm">
            <div className="mb-3 flex items-center justify-between border-b border-gray-100 pb-2 text-[11px] text-gray-500">
              <span className="font-semibold text-gray-800">{recipientName}</span>
              <span>iMessage</span>
            </div>
            <div className="flex flex-col items-end gap-2">
              {mediaAssets.map((m) => (
                <div key={m.id} className="w-56 overflow-hidden rounded-2xl border border-gray-200 bg-gray-100">
                  {m.kind === 'image' ? (
                    <img src={m.url} alt={m.name} className="h-32 w-full object-cover" />
                  ) : (
                    <div className="flex items-center gap-2 p-3 text-xs text-gray-700">
                      {m.kind === 'video' ? <Film className="h-4 w-4 text-blue-600" /> : <FileText className="h-4 w-4 text-gray-500" />}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{m.name}</p>
                        <p className="text-[10px] text-gray-500">{formatByteSize(m.bytes)}</p>
                      </div>
                    </div>
                  )}
                </div>
              ))}
              {text.trim() && (
                <div className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-[#007AFF] px-3.5 py-2 text-[13px] leading-relaxed text-white">
                  {text}
                </div>
              )}
              {report.detectedUrl && (
                <div className="w-64 overflow-hidden rounded-2xl border border-gray-200 bg-gray-50 text-left shadow-xs">
                  {report.urlPosition === 'middle' ? (
                    <div className="p-2.5 text-[11px] text-amber-700 bg-amber-50">
                      URL is mid-paragraph — iMessage may show a plain blue link instead of a rich card.
                    </div>
                  ) : (
                    <>
                      {linkPreview?.imageUrl ? (
                        <img
                          src={linkPreview.imageUrl}
                          alt={linkPreview.title}
                          className="h-32 w-full object-cover bg-gray-100"
                        />
                      ) : (
                        <div className="flex h-20 items-center justify-center bg-gray-100 text-xs text-gray-400">
                          <Globe className="h-4 w-4 mr-1" /> No og:image
                        </div>
                      )}
                      <div className="p-2.5">
                        <p className="line-clamp-2 text-xs font-semibold text-gray-900">
                          {linkPreview?.title || report.detectedUrl}
                        </p>
                        <p className="mt-0.5 truncate text-[10px] text-gray-500">
                          {linkPreview?.siteName || report.detectedUrl}
                        </p>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SMS / MMS Preview */}
        {channel === 'sms' && (
          <div className="mx-auto max-w-sm rounded-3xl border border-gray-200 bg-white p-3.5 shadow-sm">
            <div className="mb-3 flex items-center justify-between border-b border-gray-100 pb-2 text-[11px] text-gray-500">
              <span className="font-semibold text-gray-800">{recipientName}</span>
              <span className="font-mono text-[10px] rounded bg-gray-100 px-1.5 py-0.5 text-gray-700">
                {report.smsMetrics.encoding} · {report.smsMetrics.segments} seg ({report.smsMetrics.unitCount} chars)
              </span>
            </div>
            <div className="flex flex-col items-end gap-2">
              {mediaAssets.length > 0 && destination?.attachmentMode !== 'hosted_link' && (
                <div className="w-56 rounded-2xl border border-gray-200 bg-gray-50 p-2 text-xs">
                  <p className="text-[10px] font-semibold uppercase text-gray-400 mb-1">MMS Attachment</p>
                  {mediaAssets.map((m) => (
                    <div key={m.id} className="flex items-center gap-2 py-1">
                      {m.kind === 'image' ? (
                        <ImageIcon className="h-4 w-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Film className="h-4 w-4 text-amber-600 shrink-0" />
                      )}
                      <span className="truncate flex-1 text-gray-700">{m.name}</span>
                      <span className="text-[10px] text-gray-500 shrink-0">{formatByteSize(m.bytes)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-emerald-600 px-3.5 py-2 text-[13px] leading-relaxed text-white">
                {text || <span className="opacity-70">Type a message to preview SMS segments…</span>}
              </div>
            </div>
          </div>
        )}

        {/* WhatsApp Preview */}
        {channel === 'whatsapp' && (
          <div className="mx-auto max-w-sm rounded-3xl border border-emerald-200 bg-[#EFEAE2] p-3.5 shadow-sm">
            <div className="mb-3 flex items-center justify-between rounded-xl bg-[#075E54] px-3 py-2 text-xs text-white">
              <span className="font-semibold">{recipientName}</span>
              <span className="text-[10px] text-emerald-100">WhatsApp</span>
            </div>
            <div className="flex flex-col items-end">
              <div className="max-w-[92%] rounded-xl rounded-tr-sm bg-[#D9FDD3] p-2 shadow-xs">
                {report.detectedUrl && (
                  <div className="mb-2 overflow-hidden rounded-lg bg-black/5">
                    {linkPreview?.imageUrl && !waImageDropped ? (
                      <img src={linkPreview.imageUrl} alt={linkPreview.title} className="h-28 w-full object-cover" />
                    ) : waImageDropped ? (
                      <div className="bg-red-50 px-2.5 py-2 text-[11px] font-medium text-red-700">
                        Thumbnail stripped by WhatsApp ({formatByteSize(linkPreview?.imageBytes)}, {linkPreview?.imageMime || 'unknown'}).
                      </div>
                    ) : null}
                    <div className="px-2.5 py-1.5">
                      <p className="line-clamp-1 text-xs font-semibold text-gray-900">
                        {linkPreview?.title || report.detectedUrl}
                      </p>
                      {linkPreview?.description && (
                        <p className="line-clamp-2 text-[11px] text-gray-600">{linkPreview.description}</p>
                      )}
                      <p className="truncate text-[10px] text-gray-500 mt-0.5">{linkPreview?.siteName || report.detectedUrl}</p>
                    </div>
                  </div>
                )}

                {mediaAssets.map((m) => (
                  <div key={m.id} className="mb-1.5 overflow-hidden rounded-lg bg-white/70">
                    {m.kind === 'image' ? (
                      <img src={m.url} alt={m.name} className="h-32 w-full object-cover" />
                    ) : (
                      <div className="flex items-center gap-2 px-2.5 py-2 text-xs text-gray-800">
                        {m.kind === 'video' ? <Film className="h-4 w-4 text-emerald-700" /> : <FileText className="h-4 w-4 text-emerald-700" />}
                        <span className="truncate flex-1 font-medium">{m.name}</span>
                        <span className="text-[10px] text-gray-500">
                          {destination?.attachmentMode === 'document' ? 'Document · ' : ''}
                          {formatByteSize(m.bytes)}
                        </span>
                      </div>
                    )}
                  </div>
                ))}

                <p className="whitespace-pre-wrap break-words px-1 text-[13px] leading-relaxed text-gray-900">
                  {waSpans.map((sp, i) => {
                    if (sp.type === 'bold') return <strong key={i}>{sp.value}</strong>
                    if (sp.type === 'italic') return <em key={i}>{sp.value}</em>
                    if (sp.type === 'strike') return <s key={i}>{sp.value}</s>
                    if (sp.type === 'code')
                      return (
                        <code key={i} className="rounded bg-black/10 px-1 font-mono text-xs">
                          {sp.value}
                        </code>
                      )
                    if (sp.type === 'link')
                      return (
                        <span key={i} className="text-[#027EB5] underline">
                          {sp.value}
                        </span>
                      )
                    return <span key={i}>{sp.value}</span>
                  })}
                </p>
                <div className="mt-1 text-right text-[10px] text-gray-500">Just now ✓✓</div>
              </div>
            </div>
          </div>
        )}

        {/* Email Preview */}
        {channel === 'email' && (
          <div className="mx-auto max-w-md space-y-2.5">
            {/* Mobile Inbox Snippet */}
            <div className="rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 shadow-xs">
              <div className="flex items-center justify-between text-[11px] text-gray-500">
                <span className="font-bold text-gray-900">{senderName}</span>
                <span>Now</span>
              </div>
              <p className="truncate text-xs font-semibold text-gray-800 mt-0.5">
                {subject || '(No subject)'}
              </p>
              <p className="truncate text-[11px] text-gray-500">
                {preheader || text.replace(/\s+/g, ' ').slice(0, 90) || 'Preview snippet appears here…'}
              </p>
            </div>
            {/* Email Body */}
            <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
              <div className="bg-[#2A3F54] border-b-2 border-[#B99306] px-4 py-3 text-white">
                <p className="text-xs font-bold tracking-wide">Prime America Real Estate</p>
              </div>
              <div className="p-4 space-y-3">
                {primaryVideo && (
                  <div className="relative overflow-hidden rounded-xl border border-gray-200 bg-slate-900">
                    {primaryImage ? (
                      <img src={primaryImage} alt="Video poster" className="h-36 w-full object-cover opacity-80" />
                    ) : (
                      <div className="h-36 w-full flex items-center justify-center text-white/60 text-xs">
                        Hosted Video Preview Poster
                      </div>
                    )}
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white/95 text-brand-navy shadow-lg">
                        <Play className="h-5 w-5 fill-current ml-0.5" />
                      </span>
                    </div>
                  </div>
                )}
                {!primaryVideo && primaryImage && (
                  <img src={primaryImage} alt="Campaign visual" className="h-36 w-full rounded-xl object-cover border border-gray-100" />
                )}
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-gray-800">
                  {text || 'Compose your email body…'}
                </p>
                {report.detectedUrl && (
                  <div className="pt-1">
                    <span className="inline-block rounded-lg bg-[#2A3F54] px-4 py-2 text-xs font-semibold text-white">
                      {linkPreview?.title ? `View: ${linkPreview.title.slice(0, 36)}` : 'View Property Details'}
                    </span>
                  </div>
                )}
              </div>
              <div className="border-t border-gray-100 bg-gray-50 px-4 py-2 text-[10px] text-gray-500 flex justify-between">
                <span>Prime America Real Estate · New York</span>
                <span>~{formatByteSize(report.emailMetrics.estimatedHtmlBytes)} HTML</span>
              </div>
            </div>
          </div>
        )}

        {/* Social & Paid Ads Preview */}
        {channel === 'social' && (
          <div className="mx-auto max-w-sm overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-full bg-brand-navy text-brand-gold text-xs font-bold flex items-center justify-center">
                  PA
                </div>
                <div>
                  <p className="text-xs font-bold text-gray-900">Prime America Real Estate</p>
                  <p className="text-[10px] text-gray-500">
                    Sponsored / Organic · {destination?.placement?.replace('_', ' ') || '1:1 Feed'}
                  </p>
                </div>
              </div>
              <Sparkles className="h-4 w-4 text-brand-gold" />
            </div>
            <div
              className={`bg-slate-100 flex items-center justify-center overflow-hidden ${
                destination?.placement === 'story_9_16'
                  ? 'h-64'
                  : destination?.placement === 'landscape_16_9'
                    ? 'h-40'
                    : 'h-52'
              }`}
            >
              {primaryImage ? (
                <img src={primaryImage} alt="Creative" className="h-full w-full object-cover" />
              ) : (
                <div className="text-center text-xs text-gray-400 p-4">
                  <ImageIcon className="h-6 w-6 mx-auto mb-1" />
                  Attach Canva flyer, photo, or MP4 Reel
                </div>
              )}
            </div>
            <div className="p-3.5 space-y-1.5">
              {subject && <p className="text-xs font-bold text-gray-900">{subject}</p>}
              <p className="text-xs leading-relaxed text-gray-700 whitespace-pre-wrap">
                {text.length > 125 ? (
                  <>
                    {text.slice(0, 125)}
                    <span className="font-semibold text-gray-400">… more</span>
                  </>
                ) : (
                  text || 'Write your caption or ad primary text…'
                )}
              </p>
              {report.detectedUrl && (
                <div className="mt-2 flex items-center justify-between rounded-lg bg-gray-50 border border-gray-100 px-2.5 py-1.5">
                  <span className="truncate text-[11px] font-medium text-gray-600">
                    {linkPreview?.siteName || report.detectedUrl}
                  </span>
                  <span className="rounded bg-brand-navy px-2 py-0.5 text-[10px] font-semibold text-white">
                    Learn More
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Print / Direct Mail QR Preview */}
        {channel === 'print' && (
          <div className="mx-auto max-w-md rounded-2xl border-2 border-dashed border-gray-300 bg-white p-4 shadow-sm">
            <div className="flex gap-4 items-center">
              <div className="flex-1 min-w-0 space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-brand-gold">
                  Prime America Real Estate
                </span>
                <h4 className="text-sm font-bold text-brand-navy leading-snug">
                  {subject || linkPreview?.title || 'Postcard / Flyer Headline'}
                </h4>
                <p className="text-xs text-gray-600 line-clamp-4 whitespace-pre-wrap">
                  {text || 'Short direct-mail message with clear call to action…'}
                </p>
                <p className="text-[10px] text-gray-400 pt-1">Scan QR to view full photos &amp; tour</p>
              </div>
              <div className="shrink-0 flex flex-col items-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Campaign QR code"
                    className="h-24 w-24 rounded-lg border border-gray-200 p-1 bg-white"
                  />
                ) : (
                  <div className="h-24 w-24 rounded-lg border border-dashed border-gray-300 flex items-center justify-center text-[10px] text-gray-400 text-center p-2">
                    Add HTTPS link for QR
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Live Preflight Checklist */}
      <div className="border-t border-gray-100 p-3 space-y-2 bg-white">
        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-gray-500">
          <span>Preflight Checks ({report.checks.length})</span>
          {linkPreview?.imageBytes != null && (
            <span className="font-mono font-normal text-gray-400">
              og:image {formatByteSize(linkPreview.imageBytes)}
              {linkPreview.imageWidth && linkPreview.imageHeight
                ? ` · ${linkPreview.imageWidth}×${linkPreview.imageHeight}`
                : ''}
            </span>
          )}
        </div>
        {report.checks.length === 0 ? (
          <p className="text-xs text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" /> No issues detected for this channel.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {report.checks.map((c) => (
              <li
                key={c.code}
                className={`flex items-start justify-between gap-2 rounded-xl px-2.5 py-2 text-xs ${
                  c.level === 'error'
                    ? 'bg-red-50 text-red-800 border border-red-100'
                    : c.level === 'warn'
                      ? 'bg-amber-50 text-amber-900 border border-amber-100'
                      : 'bg-emerald-50/70 text-emerald-800 border border-emerald-100'
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {c.level === 'error' ? (
                    <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0 text-red-600" />
                  ) : c.level === 'warn' ? (
                    <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-600" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 shrink-0 text-emerald-600" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug">{c.title}</p>
                    <p className="text-[11px] opacity-85 mt-0.5">{c.detail}</p>
                  </div>
                </div>
                {c.remediation && onRemediate && (
                  <button
                    type="button"
                    onClick={() => onRemediate(c.remediation!)}
                    className="shrink-0 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-brand-navy border border-gray-200 hover:bg-gray-50"
                  >
                    {remediationLabel[c.remediation]}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
