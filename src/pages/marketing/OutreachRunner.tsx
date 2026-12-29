import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  BookOpen,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Film,
  Globe,
  Image as ImageIcon,
  Loader2,
  Pause,
  Pencil,
  Play,
  Save,
  Send,
  Share2,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { confirmAction } from '@/lib/feedback'
import { ChannelPreviewPane } from '@/components/marketing/ChannelPreviewPane'
import { OutreachGuideModal } from '@/components/marketing/OutreachGuideModal'
import { useAuth } from '@/context/AuthContext'
import { apiFetch } from '@/utils/api'
import { copyImageToClipboard, shareMediaWithText } from '@/utils/mediaShare'
import {
  channelHandoffLink,
  detectClientPlatform,
  type CampaignPack,
  type OutreachRun,
  type RunChannel,
} from '@/domain/outreach-protocols'
import { formatByteSize, type PreviewChannel } from '@/domain/outreach-preview'

interface QueueMediaItem {
  id: string
  name: string
  kind: 'image' | 'video' | 'pdf' | 'canva_link' | 'other'
  mime: string
  bytes: number | null
  downloadUrl: string
  publicShareUrl: string | null
}

interface QueueItemPayload {
  position: number
  cardId: string | null
  contactId: string | null
  variantIndex: number
  state: 'queued' | 'launched'
  launchedAt: string | null
  contact: {
    name: string
    firstName: string
    phone: string | null
    email: string | null
    address: string | null
    organization: string | null
    stage: string | null
    book: string
    restricted: string[]
  }
  renderedSubject: string
  renderedMessage: string
  linkUrl: string
  handoffLinks: { ios: string; android: string; desktop: string }
  media?: QueueMediaItem[]
}

interface Breakdown {
  total: number
  eligible: number
  excluded: number
  reasons: Record<string, number>
}

function addDaysIso(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

export function OutreachRunnerPage() {
  const { id: runId } = useParams<{ id?: string }>()
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const breakdown = (location.state as { breakdown?: Breakdown } | null)?.breakdown

  const [loading, setLoading] = useState(true)
  const [runsList, setRunsList] = useState<OutreachRun[]>([])
  const [campaignsList, setCampaignsList] = useState<CampaignPack[]>([])
  const [run, setRun] = useState<OutreachRun | null>(null)
  const [campaign, setCampaign] = useState<CampaignPack | null>(null)
  const [item, setItem] = useState<QueueItemPayload | null>(null)
  const [remaining, setRemaining] = useState(0)
  const [editedSubject, setEditedSubject] = useState('')
  const [editedMessage, setEditedMessage] = useState('')
  const [launchedLocal, setLaunchedLocal] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  const [showFollowUp, setShowFollowUp] = useState(false)
  const [showGuide, setShowGuide] = useState(false)
  const [followUpDate, setFollowUpDate] = useState('')
  const [followUpNote, setFollowUpNote] = useState('')
  const [confirmOptOut, setConfirmOptOut] = useState(false)
  const [busy, setBusy] = useState(false)
  const [mediaBusy, setMediaBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  // Edit Run Modal
  const [editOpen, setEditOpen] = useState(false)
  const [editCampaignId, setEditCampaignId] = useState('')
  const [editChannel, setEditChannel] = useState<RunChannel>('sms')
  const [editCooldown, setEditCooldown] = useState(7)
  const [editPaceCap, setEditPaceCap] = useState(100)
  const [savingEdit, setSavingEdit] = useState(false)

  const platform = useMemo(() => detectClientPlatform(), [])

  const loadRunsList = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await apiFetch('/api/outreach/runs')
      setRunsList(data?.runs || [])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load outreach runs')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadNext = useCallback(async () => {
    if (!runId) return
    setLoading(true)
    setError('')
    setConfirmOptOut(false)
    setShowFollowUp(false)
    setFollowUpDate('')
    setFollowUpNote('')
    try {
      const data = await apiFetch(`/api/outreach/runs/${runId}/next`)
      setRun(data.run)
      if (data.campaign) setCampaign(data.campaign)
      setRemaining(data.remaining ?? 0)
      setItem(data.item || null)
      if (data.item) {
        setEditedSubject(data.item.renderedSubject || '')
        setEditedMessage(data.item.renderedMessage || '')
        setLaunchedLocal(data.item.state === 'launched')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load next contact')
    } finally {
      setLoading(false)
    }
  }, [runId])

  useEffect(() => {
    if (runId) loadNext()
    else loadRunsList()
  }, [runId, loadNext, loadRunsList])

  const openEditModal = async () => {
    if (!run) return
    setEditCampaignId(run.campaignId)
    setEditChannel(run.channel)
    setEditCooldown(run.cooldownDays)
    setEditPaceCap(run.dailyPaceCap)
    setEditOpen(true)
    if (!campaignsList.length) {
      const res = await apiFetch('/api/campaigns').catch(() => null)
      if (res?.campaigns) setCampaignsList(res.campaigns)
    }
  }

  const handleSaveRunEdit = async () => {
    if (!run) return
    setSavingEdit(true)
    setError('')
    try {
      const res = await apiFetch(`/api/outreach/runs/${run.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          campaignId: editCampaignId,
          channel: editChannel,
          cooldownDays: editCooldown,
          dailyPaceCap: editPaceCap,
        }),
      })
      setEditOpen(false)
      setNotice(
        res?.reevaluated
          ? 'Run updated and remaining contacts re-checked for the new channel.'
          : 'Outreach run settings updated.',
      )
      await loadNext()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update run')
    } finally {
      setSavingEdit(false)
    }
  }

  const handleDeleteRun = async () => {
    if (!run) return
    if (!(await confirmAction('Delete this outreach run? Confirmed CRM activity logs stay intact.'))) return
    setBusy(true)
    try {
      await apiFetch(`/api/outreach/runs/${run.id}`, { method: 'DELETE' })
      navigate('/marketing/campaigns')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to delete run')
      setBusy(false)
    }
  }

  const computedHandoffUrl = useMemo(() => {
    if (!item || !run || run.channel === 'mail') return ''
    return channelHandoffLink(
      {
        phone: item.contact.phone,
        email: item.contact.email,
        restricted: item.contact.restricted,
      },
      run.channel,
      { subject: editedSubject, body: editedMessage },
      platform,
    )
  }, [item, run, editedSubject, editedMessage, platform])

  const attachedMedia: QueueMediaItem[] = useMemo(() => {
    if (item?.media?.length) return item.media
    return (campaign?.mediaAssets || []).map((m) => ({
      id: m.id,
      name: m.name,
      kind: m.kind,
      mime: m.mime,
      bytes: m.bytes,
      downloadUrl: m.url,
      publicShareUrl: m.publicShareUrl ?? null,
    }))
  }, [item?.media, campaign?.mediaAssets])

  const primaryMedia = attachedMedia.find((m) => m.kind !== 'canva_link') || null

  const handleLaunchApp = useCallback(async () => {
    if (!run || !item || busy) return
    setBusy(true)
    setError('')
    try {
      await apiFetch(`/api/outreach/runs/${run.id}/items/${item.position}/launch`, { method: 'POST' })
      setLaunchedLocal(true)
      if (navigator.clipboard && editedMessage) {
        navigator.clipboard.writeText(editedMessage).catch(() => {})
      }
      if (computedHandoffUrl) {
        if (computedHandoffUrl.startsWith('https://')) {
          window.open(computedHandoffUrl, '_blank', 'noopener,noreferrer')
        } else {
          window.location.href = computedHandoffUrl
        }
      }
      setNotice(
        primaryMedia && !primaryMedia.publicShareUrl
          ? 'App opened with text. Reminder: SMS/WhatsApp links cannot auto-attach files — use "Share File + Text" on mobile, "Copy Image" on desktop, or turn on Public Link Card.'
          : 'App opened — confirm Sent once you send the message, or Skip if you cancelled.',
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to launch channel app')
    } finally {
      setBusy(false)
    }
  }, [run, item, busy, computedHandoffUrl, editedMessage, primaryMedia])

  const handleShareFileAndText = async (media?: QueueMediaItem | null) => {
    if (!run || !item || mediaBusy) return
    setMediaBusy(true)
    setError('')
    try {
      await apiFetch(`/api/outreach/runs/${run.id}/items/${item.position}/launch`, { method: 'POST' })
      setLaunchedLocal(true)
      const target = media || primaryMedia
      const result = await shareMediaWithText({
        mediaUrl: target?.downloadUrl || null,
        mediaName: target?.name,
        mediaMime: target?.mime,
        title: editedSubject || campaign?.title || undefined,
        text: editedMessage,
        linkUrl: target?.publicShareUrl || item.linkUrl || null,
      })
      setNotice(result.message)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to share media')
    } finally {
      setMediaBusy(false)
    }
  }

  const handleCopyImage = async (media: QueueMediaItem) => {
    setMediaBusy(true)
    try {
      const res = await copyImageToClipboard(media.downloadUrl)
      if (res.ok) setNotice(res.message)
      else setError(res.message)
    } finally {
      setMediaBusy(false)
    }
  }

  const handleInsertPublicMediaLink = (publicUrl: string) => {
    if (!publicUrl) return
    if (!editedMessage.includes(publicUrl)) {
      setEditedMessage((prev) => `${prev.trim()}\n\n${publicUrl}`.trim())
      setNotice('Inserted Public Media Card Link into message (renders thumbnail preview in SMS & WhatsApp).')
    }
  }

  const handleComplete = useCallback(
    async (outcome: 'sent' | 'skipped' | 'opted_out') => {
      if (!run || !item || busy) return
      setBusy(true)
      setError('')
      try {
        await apiFetch(`/api/outreach/runs/${run.id}/items/${item.position}/complete`, {
          method: 'POST',
          body: JSON.stringify({
            outcome,
            followUpDate: outcome === 'sent' && followUpDate ? followUpDate : undefined,
            note: outcome === 'sent' && followUpNote.trim() ? followUpNote.trim() : undefined,
          }),
        })
        setNotice(
          outcome === 'sent'
            ? `Confirmed sent to ${item.contact.name}.`
            : outcome === 'opted_out'
              ? `Recorded ${run.channel.toUpperCase()} opt-out for ${item.contact.name} in CRM.`
              : `Skipped ${item.contact.name}.`,
        )
        await loadNext()
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Unable to save outcome')
      } finally {
        setBusy(false)
      }
    },
    [run, item, busy, followUpDate, followUpNote, loadNext],
  )

  const handleTogglePause = async () => {
    if (!run || busy) return
    const nextStatus = run.status === 'paused' ? 'active' : 'paused'
    setBusy(true)
    try {
      await apiFetch(`/api/outreach/runs/${run.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: nextStatus }),
      })
      setRun((prev) => (prev ? { ...prev, status: nextStatus } : prev))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update run status')
    } finally {
      setBusy(false)
    }
  }

  const paceExceeded = !!(run && (run.todaySentCount ?? 0) >= run.dailyPaceCap)

  // Structured machine-readable payload for external AI browser automation agents
  // Contains ONLY the current authorized item — zero auth tokens or other contacts
  const agentStatus = loading
    ? 'loading'
    : busy || mediaBusy
      ? 'saving'
      : !item
        ? 'complete'
        : run?.status === 'paused'
          ? 'paused'
          : launchedLocal
            ? 'launched'
            : 'ready'

  const machineStateJson = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    return JSON.stringify(
      {
        surface: 'outreach-runner',
        protocolVersion: '1.1',
        status: agentStatus,
        runId: run?.id ?? null,
        channel: run?.channel ?? null,
        remaining,
        todaySentCount: run?.todaySentCount ?? 0,
        dailyPaceCap: run?.dailyPaceCap ?? 100,
        paceExceeded,
        item: item
          ? {
              position: item.position,
              state: launchedLocal ? 'launched' : item.state,
              variantIndex: item.variantIndex,
              recipient: {
                name: item.contact.name,
                firstName: item.contact.firstName,
                phone: item.contact.phone,
                email: item.contact.email,
                address: item.contact.address,
              },
              subject: editedSubject,
              message: editedMessage,
              linkUrl: item.linkUrl || null,
              handoffUrl: computedHandoffUrl || null,
              media: attachedMedia.map((m) => ({
                name: m.name,
                kind: m.kind,
                mime: m.mime,
                bytes: m.bytes,
                downloadUrl: m.downloadUrl.startsWith('/') ? `${origin}${m.downloadUrl}` : m.downloadUrl,
                publicShareUrl: m.publicShareUrl,
              })),
            }
          : null,
      },
      null,
      2,
    ).replace(/</g, '\\u003c')
  }, [
    agentStatus,
    run,
    remaining,
    paceExceeded,
    item,
    launchedLocal,
    editedSubject,
    editedMessage,
    computedHandoffUrl,
    attachedMedia,
  ])

  const handleCopyAiBrowserPrompt = async () => {
    const channelLabel = run?.channel?.toUpperCase() || 'SMS'
    const prompt = [
      `You are assisting with a Prime America Workspace Outreach Run on ${window.location.href} (Channel: ${channelLabel}).`,
      `1. Read the current contact payload from: JSON.parse(document.getElementById('workspace-runner-state').textContent).`,
      `2. Stop immediately if status === 'complete', status === 'paused', remaining === 0, or paceExceeded === true.`,
      `3. For the current recipient (item.recipient + item.message + item.subject):`,
      `   - Open or switch to the target ${channelLabel} web/app tab using item.handoffUrl (or click [data-agent-action="launch-channel"]).`,
      `   - If item.media is non-empty, either attach the file downloaded from [data-agent-action="download-media"] or ensure item.media[0].publicShareUrl is included in the message.`,
      `   - Verify recipient phone/email matches item.recipient before sending.`,
      `4. After the message is sent, return to this Workspace tab and click [data-agent-action="confirm-sent"] (or [data-agent-action="skip-contact"] if skipped, or [data-agent-action="opt-out"] if they asked to stop).`,
      `5. Wait until [data-agent-surface="outreach-runner"][data-agent-status="ready"] updates to the next item.position before continuing.`,
    ].join('\n')
    try {
      await navigator.clipboard.writeText(prompt)
      setNotice('Copied AI Browser Automation Prompt — paste into Chrome AI, Operator, Claude for Chrome, or your browser agent.')
    } catch {
      setError('Could not access clipboard.')
    }
  }

  // Desktop keyboard shortcuts
  useEffect(() => {
    if (!run || !item || run.status !== 'active' || editOpen || showGuide) return
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.code === 'Space') {
        e.preventDefault()
        handleLaunchApp()
      } else if (e.key === 'Enter' && launchedLocal) {
        e.preventDefault()
        handleComplete('sent')
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault()
        handleComplete('skipped')
      } else if (e.key.toLowerCase() === 'o') {
        e.preventDefault()
        setConfirmOptOut((v) => !v)
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setShowFollowUp((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [run, item, launchedLocal, editOpen, showGuide, handleLaunchApp, handleComplete])

  // Runs Directory view when visited without :id
  if (!runId) {
    return (
      <Layout title="Outreach Runs">
        <OutreachGuideModal open={showGuide} onClose={() => setShowGuide(false)} />
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Resumable Outreach Runs</h2>
            <p className="text-sm text-gray-500">Pick up, edit, or resume any Rapid-Send session right where you left off.</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              <BookOpen className="h-3.5 w-3.5" /> Guide
            </button>
            <button
              type="button"
              onClick={() => navigate('/marketing/campaigns')}
              className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              Campaign Studio
            </button>
            <button
              type="button"
              onClick={() => navigate('/contacts')}
              className="rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light"
            >
              Pick Contacts
            </button>
          </div>
        </div>
        {error && <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs text-red-700">{error}</div>}
        {loading ? (
          <div className="py-12 text-center text-sm text-gray-500">Loading runs…</div>
        ) : runsList.length === 0 ? (
          <div className="rounded-2xl border border-gray-100 bg-white p-8 text-center shadow-card">
            <p className="text-sm font-semibold text-gray-800">No outreach runs yet</p>
            <p className="mt-1 text-xs text-gray-500">
              Select contacts in Address Book or a CRM Mailing List and click &ldquo;Start Outreach&rdquo;.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {runsList.map((r) => {
              const done = r.sentCount + r.skippedCount + r.optedOutCount
              const pct = r.eligibleCount ? Math.min(100, Math.round((done / r.eligibleCount) * 100)) : 100
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => navigate(`/marketing/runs/${r.id}`)}
                  className="rounded-2xl border border-gray-100 bg-white p-4 text-left shadow-card hover:border-brand-navy/40 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-gray-900 truncate">{r.campaignTitle || 'Outreach Run'}</p>
                    <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-gray-700">
                      {r.channel} · {r.status}
                    </span>
                  </div>
                  <div className="mt-3 h-2 w-full rounded-full bg-gray-100 overflow-hidden">
                    <div className="h-full bg-brand-navy transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-gray-500">
                    <span>
                      {r.sentCount} sent · {r.skippedCount} skipped · {r.optedOutCount} opted out
                    </span>
                    <span className="font-mono font-semibold text-gray-700">
                      {done}/{r.eligibleCount}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </Layout>
    )
  }

  const processed = run ? run.sentCount + run.skippedCount + run.optedOutCount : 0
  const pct = run?.eligibleCount ? Math.min(100, Math.round((processed / run.eligibleCount) * 100)) : 100
  const previewChannel: PreviewChannel =
    run?.channel === 'whatsapp' ? 'whatsapp' : run?.channel === 'email' ? 'email' : 'sms'

  return (
    <Layout title="Rapid-Send Runner">
      <OutreachGuideModal open={showGuide} onClose={() => setShowGuide(false)} />

      {/* Deterministic machine-readable state block for external AI browser controllers */}
      <script id="workspace-runner-state" type="application/json" dangerouslySetInnerHTML={{ __html: machineStateJson }} />

      <div
        data-agent-surface="outreach-runner"
        data-agent-status={agentStatus}
        data-agent-run-id={run?.id || ''}
        data-agent-channel={run?.channel || ''}
        data-agent-remaining={String(remaining)}
        data-agent-pace-exceeded={String(paceExceeded)}
      >
        {/* Top Bar */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/marketing/campaigns')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Hub
            </button>
            {run && (
              <div>
                <h2 className="text-base font-bold text-gray-900">{run.campaignTitle || 'Rapid-Send Runner'}</h2>
                <p className="text-xs text-gray-500">
                  Channel: <span className="font-semibold uppercase">{run.channel}</span> · Source: {run.sourceBook} · Cooldown: {run.cooldownDays}d
                </p>
              </div>
            )}
          </div>
          {run && (
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-agent-field="pace-status"
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold border ${
                  paceExceeded ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-white text-gray-700 border-gray-200'
                }`}
              >
                Today: {run.todaySentCount ?? 0} / {run.dailyPaceCap}
              </span>
              <button
                type="button"
                data-agent-action="copy-ai-task"
                onClick={handleCopyAiBrowserPrompt}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
              >
                <Bot className="h-3.5 w-3.5" /> AI Browser Prompt
              </button>
              <button
                type="button"
                data-agent-action="edit-run"
                onClick={openEditModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit Run
              </button>
              {campaign && (
                <button
                  type="button"
                  onClick={() => navigate(`/marketing/campaigns/${campaign.id}?returnToRun=${run.id}`)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Edit Pack
                </button>
              )}
              {run.status !== 'completed' && (
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                >
                  {run.status === 'paused' ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                  {run.status === 'paused' ? 'Resume' : 'Pause'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                <BookOpen className="h-3.5 w-3.5" /> Guide
              </button>
            </div>
          )}
        </div>

        {/* Pre-Run Eligibility Breakdown Banner */}
        {breakdown && (
          <div className="mb-4 rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-2.5 text-xs text-blue-900 flex flex-wrap gap-x-4 gap-y-1">
            <span className="font-bold">Audience Frozen: {breakdown.total} checked → {breakdown.eligible} eligible</span>
            {breakdown.reasons.cooldown > 0 && <span>{breakdown.reasons.cooldown} skipped (cooldown)</span>}
            {breakdown.reasons.restricted > 0 && <span>{breakdown.reasons.restricted} skipped (opted out)</span>}
            {breakdown.reasons.missing_destination > 0 && <span>{breakdown.reasons.missing_destination} missing phone/email</span>}
          </div>
        )}

        {/* Carrier Pacing Guardrail Alert */}
        {paceExceeded && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              You have confirmed {run?.todaySentCount} {run?.channel.toUpperCase()} messages today (pace cap {run?.dailyPaceCap}).
              Take a break or switch channels via <strong>Edit Run</strong> to protect your phone number from carrier spam filters.
            </span>
          </div>
        )}

        {/* Progress Strip */}
        {run && (
          <div className="mb-5 rounded-2xl border border-gray-100 bg-white p-4 shadow-card">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-bold text-gray-800" data-agent-field="run-remaining">
                Progress: {processed} of {run.eligibleCount} ({pct}%) · {remaining} remaining
              </span>
              <span className="text-gray-500">
                {run.sentCount} sent · {run.skippedCount} skipped · {run.optedOutCount} opted out · {run.excludedCount} excluded
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-gray-100 overflow-hidden">
              <div className="h-full bg-brand-navy transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" aria-live="polite" className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800">
            {notice}
          </div>
        )}

        {loading ? (
          <div className="py-16 flex items-center justify-center text-sm text-gray-500 gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking live CRM eligibility…
          </div>
        ) : !item ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-gray-100 bg-white p-8 text-center shadow-card space-y-4">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-bold text-gray-900">Outreach Run Complete</h3>
            <p className="text-xs text-gray-600">
              All eligible contacts have been processed and every confirmed outreach &amp; opt-out is logged in CRM.
              Want to re-run on another channel (e.g., Email instead of SMS)? Click <strong>Edit Run</strong>.
            </p>
            {run && (
              <div className="grid grid-cols-4 gap-2 pt-2">
                <div className="rounded-xl bg-emerald-50 p-3">
                  <p className="text-lg font-bold text-emerald-800">{run.sentCount}</p>
                  <p className="text-[11px] text-emerald-700">Confirmed</p>
                </div>
                <div className="rounded-xl bg-gray-50 p-3">
                  <p className="text-lg font-bold text-gray-800">{run.skippedCount}</p>
                  <p className="text-[11px] text-gray-600">Skipped</p>
                </div>
                <div className="rounded-xl bg-red-50 p-3">
                  <p className="text-lg font-bold text-red-700">{run.optedOutCount}</p>
                  <p className="text-[11px] text-red-600">Opted Out</p>
                </div>
                <div className="rounded-xl bg-amber-50 p-3">
                  <p className="text-lg font-bold text-amber-800">{run.excludedCount}</p>
                  <p className="text-[11px] text-amber-700">Excluded</p>
                </div>
              </div>
            )}
            <div className="flex justify-center gap-2 pt-3">
              <button
                type="button"
                onClick={openEditModal}
                className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                Switch Channel / Edit Run
              </button>
              <button
                type="button"
                onClick={() => navigate('/marketing/campaigns')}
                className="rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light"
              >
                Back to Hub
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 rounded-2xl border border-gray-200 bg-white p-5 shadow-card space-y-4">
              {/* Recipient Header */}
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-gray-100 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-gray-900" data-agent-field="recipient-name">
                      {item.contact.name}
                    </h3>
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-gray-600">
                      #{item.position} · Variant {item.variantIndex + 1}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {item.contact.phone && (
                      <span data-agent-field="recipient-phone" className="mr-2">
                        {item.contact.phone}
                      </span>
                    )}
                    {item.contact.email && (
                      <span data-agent-field="recipient-email" className="mr-2">
                        {item.contact.email}
                      </span>
                    )}
                    {item.contact.organization ? `· ${item.contact.organization}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    data-agent-field="item-state"
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      launchedLocal ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-700'
                    }`}
                  >
                    {launchedLocal ? 'App opened — confirm outcome' : 'Ready to launch'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowPreview((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 lg:hidden"
                  >
                    <Eye className="h-3.5 w-3.5" /> {showPreview ? 'Hide Preview' : 'Preview'}
                  </button>
                </div>
              </div>

              {/* Dedicated Working Media Bar (fixes binary attachment sending on Mobile, Desktop & SMS/WA links) */}
              {attachedMedia.length > 0 && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-blue-950">
                      Attached Media ({attachedMedia.length}) — Choose How to Deliver:
                    </span>
                    {campaign && (
                      <button
                        type="button"
                        onClick={() => navigate(`/marketing/campaigns/${campaign.id}?returnToRun=${run?.id}`)}
                        className="text-[11px] font-semibold text-blue-700 hover:underline"
                      >
                        Manage Media
                      </button>
                    )}
                  </div>
                  {attachedMedia.map((m) => (
                    <div key={m.id} className="rounded-lg bg-white border border-blue-100 p-2.5 space-y-2">
                      <div className="flex items-center gap-2 text-xs">
                        {m.kind === 'video' ? (
                          <Film className="h-4 w-4 text-blue-600 shrink-0" />
                        ) : (
                          <ImageIcon className="h-4 w-4 text-emerald-600 shrink-0" />
                        )}
                        <span className="font-semibold text-gray-900 truncate flex-1">{m.name}</span>
                        <span className="text-[11px] text-gray-500 shrink-0">{formatByteSize(m.bytes)}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {m.kind !== 'canva_link' && (
                          <button
                            type="button"
                            disabled={mediaBusy}
                            data-agent-action="share-media"
                            onClick={() => handleShareFileAndText(m)}
                            className="inline-flex items-center gap-1 rounded-lg bg-brand-navy px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-navy-light disabled:opacity-50"
                          >
                            <Share2 className="h-3 w-3" /> Share File + Text (Mobile)
                          </button>
                        )}
                        {m.kind === 'image' && (
                          <button
                            type="button"
                            disabled={mediaBusy}
                            data-agent-action="copy-image"
                            onClick={() => handleCopyImage(m)}
                            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-gray-800 hover:bg-gray-50"
                          >
                            <Copy className="h-3 w-3" /> Copy Image (Cmd+V)
                          </button>
                        )}
                        {m.publicShareUrl ? (
                          <button
                            type="button"
                            data-agent-action="insert-public-media-link"
                            data-agent-field="media-public-url"
                            onClick={() => handleInsertPublicMediaLink(m.publicShareUrl!)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            <Globe className="h-3 w-3" />
                            {editedMessage.includes(m.publicShareUrl) ? 'Media Link Included ✓' : 'Insert Media Link Card'}
                          </button>
                        ) : (
                          campaign && (
                            <button
                              type="button"
                              onClick={() => navigate(`/marketing/campaigns/${campaign.id}?returnToRun=${run?.id}`)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                            >
                              <Globe className="h-3 w-3" /> Enable Public Link Card for SMS/WA
                            </button>
                          )
                        )}
                        <a
                          href={m.downloadUrl}
                          download={m.name}
                          data-agent-action="download-media"
                          data-agent-field="media-download-url"
                          className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-gray-700 hover:bg-gray-50"
                        >
                          <Download className="h-3 w-3" /> Download
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Editable per-contact message */}
              {run?.channel === 'email' && (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Subject</label>
                  <input
                    data-agent-field="subject-text"
                    value={editedSubject}
                    onChange={(e) => setEditedSubject(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                  />
                </div>
              )}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-gray-600">Personalized Message</label>
                  <button
                    type="button"
                    data-agent-action="copy-message"
                    onClick={() => {
                      navigator.clipboard?.writeText(editedMessage)
                      setNotice('Message copied to clipboard.')
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500 hover:text-brand-navy"
                  >
                    <Copy className="h-3 w-3" /> Copy Text
                  </button>
                </div>
                <textarea
                  rows={5}
                  data-agent-field="message-text"
                  value={editedMessage}
                  onChange={(e) => setEditedMessage(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm leading-relaxed focus:border-brand-navy focus:outline-none"
                />
              </div>

              {/* Optional Follow-up Drawer */}
              {showFollowUp && (
                <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-gray-700">Schedule follow-up:</span>
                    <button
                      type="button"
                      onClick={() => setFollowUpDate(addDaysIso(2))}
                      className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                    >
                      +2 days
                    </button>
                    <button
                      type="button"
                      onClick={() => setFollowUpDate(addDaysIso(7))}
                      className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                    >
                      +7 days
                    </button>
                    <input
                      type="date"
                      value={followUpDate}
                      onChange={(e) => setFollowUpDate(e.target.value)}
                      className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs"
                    />
                  </div>
                  <input
                    value={followUpNote}
                    onChange={(e) => setFollowUpNote(e.target.value)}
                    placeholder="Optional CRM outcome note…"
                    className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              )}

              {/* Inline Opt-Out Confirmation */}
              {confirmOptOut && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-red-800">
                    Block future {run?.channel.toUpperCase()} outreach for {item.contact.name} in CRM?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmOptOut(false)}
                      className="rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-semibold text-gray-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      data-agent-action="confirm-opt-out"
                      onClick={() => handleComplete('opted_out')}
                      className="rounded-lg bg-red-600 px-3 py-1 text-xs font-bold text-white hover:bg-red-700"
                    >
                      Confirm Opt-Out
                    </button>
                  </div>
                </div>
              )}

              {/* Primary Thumb / Keyboard / AI-Agent Controls */}
              <div className="pt-2 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    data-agent-action="launch-channel"
                    data-agent-field="handoff-url"
                    data-handoff-url={computedHandoffUrl}
                    disabled={busy || run?.status === 'paused' || (!computedHandoffUrl && run?.channel !== 'mail')}
                    onClick={handleLaunchApp}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3 text-sm font-bold text-white hover:bg-brand-navy-light disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    Open in {run?.channel === 'whatsapp' ? 'WhatsApp' : run?.channel === 'email' ? 'Email' : run?.channel === 'call' ? 'Phone' : 'Messages'}
                    <ExternalLink className="h-3.5 w-3.5 opacity-80" />
                  </button>
                  <button
                    type="button"
                    data-agent-action="confirm-sent"
                    disabled={busy || run?.status === 'paused'}
                    onClick={() => handleComplete('sent')}
                    className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition-colors disabled:opacity-50 ${
                      launchedLocal
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'border-2 border-emerald-600 bg-white text-emerald-700 hover:bg-emerald-50'
                    }`}
                  >
                    <Check className="h-4 w-4" />
                    Confirm Sent &amp; Next
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      data-agent-action="skip-contact"
                      onClick={() => handleComplete('skipped')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                    >
                      <SkipForward className="h-3.5 w-3.5" /> Skip (S)
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      data-agent-action="opt-out"
                      onClick={() => setConfirmOptOut((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      <Ban className="h-3.5 w-3.5" /> Opt Out (O)
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowFollowUp((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                    >
                      <Calendar className="h-3.5 w-3.5" /> Follow-up (F)
                    </button>
                  </div>
                  <span className="text-[11px] text-gray-400 hidden sm:inline">
                    Space = Open · Enter = Confirm · S = Skip · O = Opt Out
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Live Preview Pane for This Exact Recipient */}
            <div className={`lg:col-span-5 ${showPreview ? 'block' : 'hidden lg:block'}`}>
              <ChannelPreviewPane
                compact
                channel={previewChannel}
                text={editedMessage}
                subject={editedSubject}
                linkUrl={item.linkUrl || null}
                linkPreview={campaign?.linkPreview || null}
                mediaAssets={campaign?.mediaAssets || []}
                destination={campaign?.destinationVersions?.[previewChannel]}
                compliance={campaign?.compliance}
                senderName={user?.name || 'Prime America Agent'}
                recipientName={item.contact.name}
              />
            </div>
          </div>
        )}
      </div>

      {/* Edit Run Modal */}
      {editOpen && run && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900">Edit Outreach Run</h3>
              <button type="button" onClick={() => setEditOpen(false)} className="text-gray-400 hover:text-gray-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Campaign Pack</label>
                <select
                  value={editCampaignId}
                  onChange={(e) => setEditCampaignId(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm bg-white"
                >
                  {campaignsList.length === 0 && campaign && (
                    <option value={campaign.id}>{campaign.title}</option>
                  )}
                  {campaignsList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Channel (re-checks remaining contacts automatically)
                </label>
                <select
                  value={editChannel}
                  onChange={(e) => setEditChannel(e.target.value as RunChannel)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm bg-white"
                >
                  <option value="sms">SMS / iMessage</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="email">Email</option>
                  <option value="call">Phone Call</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Daily Pace Cap</label>
                  <input
                    type="number"
                    min={10}
                    max={1000}
                    value={editPaceCap}
                    onChange={(e) => setEditPaceCap(Number(e.target.value) || 100)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Cooldown (Days)</label>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={editCooldown}
                    onChange={(e) => setEditCooldown(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={handleDeleteRun}
                className="inline-flex items-center gap-1 rounded-xl border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete Run
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={handleSaveRunEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light disabled:opacity-60"
                >
                  {savingEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}
