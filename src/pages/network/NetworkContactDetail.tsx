import { useWorkspaceDateTime } from '@/hooks/useWorkspaceDateTime'
import { DuplicateRecordNotice, type DuplicateMatch } from '@/components/common/DuplicateRecordNotice'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Save,
  Send,
  Star,
  Trash2,
  TrendingUp,
  User2,
  Users,
  X,
  ZoomIn,
} from 'lucide-react'
import { Layout } from '@/components/layout/Layout'
import { confirmAction, toast } from '@/lib/feedback'
import { SkeletonBlock, SkeletonCard } from '@/components/common/SkeletonLoader'
import { CompanyLogo } from '@/components/network/CompanyLogo'
import { useAuth } from '@/context/AuthContext'
import {
  companyLogoUrl,
  companySlug,
  extractBusinessDomain,
  formatMapsUrl,
  safeExternalUrl,
} from '@/domain/network-companies'

type Connection = {
  id: string
  name: string
  title?: string
  company?: string
  email?: string
  phone?: string
  telephone?: string
  fax?: string
  website?: string
  poi?: string
  type?: string
  notes?: string
  experience_rating?: number | null
  experience_notes?: string
  is_private?: number | boolean
  in_my_network?: number | boolean
  business_card_key?: string
  picture_url?: string
  total_referrals?: number
  successful_referrals?: number
  address?: string
  created_by?: string
  owner_name?: string
}

type Referral = {
  id: string
  recipient_connection_id: string
  client_name: string
  referral_type: string
  status: string
  created_at: string
  sender_name?: string
  notes?: string
  experience_rating?: number | null
  experience_notes?: string | null
}

type Txn = {
  id: string
  name: string
  status: string
  created_at: string
  target_close_date?: string | null
  parties_involved?: string | null
}

type CrmContactOption = {
  id: string
  first_name: string
  last_name: string
  email?: string | null
  phone?: string | null
}

function toLower(value: unknown): string {
  return typeof value === 'string' ? value.toLowerCase() : ''
}

function safeJsonParse(value: unknown): any {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function formatTypeLabel(type?: string | null): string {
  if (!type) return 'Partner'
  return type
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

export function NetworkContactDetailPage() {
  const { formatDate } = useWorkspaceDateTime()
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()

  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [duplicateResult, setDuplicateResult] = useState<{ key: string; matches: DuplicateMatch[] } | null>(null)
  const [isUploadingPicture, setIsUploadingPicture] = useState(false)
  const [isUploadingBusinessCard, setIsUploadingBusinessCard] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  const [allConnections, setAllConnections] = useState<Connection[]>([])
  const [connection, setConnection] = useState<Connection | null>(null)
  const [form, setForm] = useState<Connection | null>(null)
  const [referrals, setReferrals] = useState<Referral[]>([])
  const [transactions, setTransactions] = useState<Txn[]>([])
  const [crmContacts, setCrmContacts] = useState<CrmContactOption[]>([])
  const [types, setTypes] = useState<string[]>([
    'broker',
    'attorney',
    'inspector',
    'contractor',
    'title',
    'mortgage',
    'colleague',
  ])

  const [isEditOpen, setIsEditOpen] = useState(false)
  const [isIntroOpen, setIsIntroOpen] = useState(false)
  const [enlargedImage, setEnlargedImage] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [actionBusy, setActionBusy] = useState(false)
  const [introFeedback, setIntroFeedback] = useState<string | null>(null)

  const fetchData = async () => {
    if (!id) return
    setIsLoading(true)
    try {
      const [connRes, refRes, txRes] = await Promise.all([
        fetch(`/api/network${['admin', 'broker'].includes(user?.role || '') ? '?owner=all' : ''}`),
        fetch(`/api/network/referrals${['admin', 'broker'].includes(user?.role || '') ? '?sender=all' : ''}`),
        fetch('/api/transactions'),
      ])

      const [connJson, refJson, txJson] = await Promise.all([
        connRes.json(),
        refRes.json(),
        txRes.json(),
      ])

      const list: Connection[] = Array.isArray(connJson?.data) ? connJson.data : []
      setAllConnections(list)
      const found = list.find((c) => c.id === id) || null
      setConnection(found)
      setForm(found ? { ...found } : null)

      setReferrals(Array.isArray(refJson?.data) ? refJson.data : [])
      setTransactions(Array.isArray(txJson?.data) ? txJson.data : [])
    } catch (e) {
      console.error(e)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void fetchData()
    fetch('/api/contacts?limit=100&lifecycle_stage=all&is_archived=0')
      .then((res) => res.json())
      .then((json) => setCrmContacts(Array.isArray(json?.data?.contacts) ? json.data.contacts : []))
      .catch(() => {})
    async function loadModuleSettings() {
      try {
        const res = await fetch('/api/workspace-settings?key=module_settings')
        const json = await res.json()
        if (json.success && json.data?.value) {
          const settings = typeof json.data.value === 'string' ? JSON.parse(json.data.value) : json.data.value
          const customTypes = settings.network_connection_types || []
          if (customTypes.length > 0) {
            setTypes(customTypes)
          }
        }
      } catch (e) {
        console.error(e)
      }
    }
    void loadModuleSettings()
  }, [id, user?.role])

  const isManager = Boolean(user && ['admin', 'broker'].includes(user.role))
  const canEdit = Boolean(connection && (isManager || connection.created_by === user?.id))
  const slug = useMemo(() => companySlug(connection?.company), [connection?.company])
  const inferredDomain = useMemo(
    () => extractBusinessDomain(connection?.website, connection?.email),
    [connection?.website, connection?.email],
  )
  const logoUrl = useMemo(() => companyLogoUrl(inferredDomain, null), [inferredDomain])

  const colleagues = useMemo(() => {
    if (!slug || !connection) return []
    return allConnections.filter((c) => c.id !== connection.id && companySlug(c.company) === slug)
  }, [allConnections, connection, slug])

  const relatedReferrals = useMemo(() => {
    if (!id) return []
    return referrals
      .filter((r) => r.recipient_connection_id === id)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  }, [referrals, id])

  const relatedTransactions = useMemo(() => {
    if (!connection) return []
    const name = toLower(connection.name)
    const email = toLower(connection.email)
    const phone = toLower(connection.phone || connection.telephone)
    const company = toLower(connection.company)

    return transactions.filter((tx) => {
      const txName = toLower(tx.name)
      const partiesRaw = safeJsonParse(tx.parties_involved)
      const partiesString = toLower(JSON.stringify(partiesRaw || tx.parties_involved || ''))

      if (name && (txName.includes(name) || partiesString.includes(name))) return true
      if (email && partiesString.includes(email)) return true
      if (phone && partiesString.includes(phone)) return true
      if (company && partiesString.includes(company)) return true
      return false
    })
  }, [transactions, connection])

  const pipelineStats = useMemo(() => {
    const stats: Record<string, number> = {}
    relatedTransactions.forEach((tx) => {
      stats[tx.status] = (stats[tx.status] || 0) + 1
    })
    return stats
  }, [relatedTransactions])

  const handleSave = async (allowDuplicate = false) => {
    if (!id || !form || isSaving) return
    setIsSaving(true)
    try {
      const res = await fetch(`/api/network/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, allow_duplicate: allowDuplicate }),
      })
      const json = await res.json()
      if (res.status === 409 && json.code === 'POSSIBLE_DUPLICATE') {
        setDuplicateResult({ key: JSON.stringify(form), matches: json.duplicates })
        return
      }
      if (!json.success) throw new Error(json.error || 'Failed to save')
      setDuplicateResult(null)
      setIsEditOpen(false)
      await fetchData()
    } catch (e: any) {
      toast.error(e.message || 'Failed to update connection')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!id) return
    if (!(await confirmAction('Delete this network connection?'))) return
    setIsDeleting(true)
    try {
      const res = await fetch(`/api/network/${id}`, { method: 'DELETE' })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'Failed to delete')
      toast.success('Connection deleted.')
      navigate('/network')
    } catch (e: any) {
      toast.error(e.message || 'Failed to delete connection')
    } finally {
      setIsDeleting(false)
    }
  }

  const handleNetworkAction = async (action: 'save' | 'share') => {
    if (!id || actionBusy) return
    setActionBusy(true)
    try {
      const response = await fetch(`/api/network/${id}/${action}`, { method: 'POST' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not update network')
      await fetchData()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update network')
    } finally {
      setActionBusy(false)
    }
  }

  const handleCopyCard = async () => {
    if (!connection) return
    const text = [
      connection.name,
      connection.title,
      connection.company,
      connection.email && `Email: ${connection.email}`,
      (connection.phone || connection.telephone) && `Phone: ${connection.phone || connection.telephone}`,
      connection.website && `Website: ${connection.website}`,
      connection.address && `Address: ${connection.address}`,
    ]
      .filter(Boolean)
      .join('\n')

    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      window.prompt('Copy connection details:', text)
    }
  }

  const handleSendIntroduction = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!connection) return
    const fd = new FormData(e.currentTarget)
    const crmContactId = String(fd.get('crm_contact_id') || '')
    const referralType = String(fd.get('referral_type') || 'buy')
    const notes = String(fd.get('notes') || '')
    if (!crmContactId) return

    try {
      const res = await fetch('/api/network/referrals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient_connection_id: connection.id,
          crm_contact_id: crmContactId,
          referral_type: referralType,
          notes,
        }),
      })
      if (res.ok) {
        setIsIntroOpen(false)
        setIntroFeedback('Introduction logged in Referral Tracker.')
        window.setTimeout(() => setIntroFeedback(null), 4000)
        await fetchData()
      }
    } catch (err) {
      console.error(err)
    }
  }

  const uploadPicture = async (file: File) => {
    if (!id || !form) return
    setIsUploadingPicture(true)
    try {
      const uploadForm = new FormData()
      uploadForm.append('entity_type', 'network_connection_picture')
      uploadForm.append('entity_id', id)
      uploadForm.append('file', file)

      const res = await fetch('/api/documents', { method: 'POST', body: uploadForm })
      const json = await res.json()
      if (!json.success || !json.data?.id) throw new Error(json.error || 'Upload failed')
      setForm((prev) => (prev ? { ...prev, picture_url: `/api/documents/${json.data.id}/download` } : prev))
    } catch (e: any) {
      toast.error(e.message || 'Failed to upload picture')
    } finally {
      setIsUploadingPicture(false)
    }
  }

  const uploadBusinessCard = async (file: File) => {
    if (!id || !form) return
    setIsUploadingBusinessCard(true)
    try {
      const uploadForm = new FormData()
      uploadForm.append('entity_type', 'network_business_card')
      uploadForm.append('entity_id', id)
      uploadForm.append('file', file)

      const res = await fetch('/api/documents', { method: 'POST', body: uploadForm })
      const json = await res.json()
      if (!json.success || !json.data?.id) throw new Error(json.error || 'Upload failed')
      setForm((prev) => (prev ? { ...prev, business_card_key: `/api/documents/${json.data.id}/download` } : prev))
    } catch (e: any) {
      toast.error(e.message || 'Failed to upload business card')
    } finally {
      setIsUploadingBusinessCard(false)
    }
  }

  if (isLoading) {
    return (
      <Layout title="Network Profile">
        <div className="max-w-5xl mx-auto p-4 space-y-6">
          <SkeletonBlock width="w-28" height="h-9" />
          <SkeletonCard lines={4} />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <SkeletonCard lines={6} />
            </div>
            <SkeletonCard lines={5} />
          </div>
        </div>
      </Layout>
    )
  }

  if (!connection || !form) {
    return (
      <Layout title="Network Profile">
        <div className="max-w-3xl mx-auto rounded-ws-lg border border-ws-border bg-ws-surface p-10 text-center shadow-sm">
          <p className="text-ws-ink-muted">Connection not found.</p>
          <button
            type="button"
            onClick={() => navigate('/network')}
            className="mt-4 inline-flex items-center gap-2 rounded-ws-md bg-ws-primary px-4 py-2 text-sm font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Network
          </button>
        </div>
      </Layout>
    )
  }

  const primaryPhone = connection.phone || connection.telephone
  const websiteHref = safeExternalUrl(connection.website)
  const mapsHref = formatMapsUrl(connection.address)

  return (
    <Layout title={connection.name}>
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('/network')}
            className="inline-flex items-center gap-2 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Network
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {connection.created_by !== user?.id && (
              <button
                type="button"
                disabled={Boolean(connection.in_my_network) || actionBusy}
                onClick={() => void handleNetworkAction('save')}
                className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover disabled:opacity-60 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5 text-ws-success" />
                {connection.in_my_network ? 'In My Network' : 'Save to My Network'}
              </button>
            )}
            {Boolean(connection.is_private) && isManager && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleNetworkAction('share')}
                className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-success hover:bg-ws-success-soft cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5" /> Share to Brokerage
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setForm({ ...connection })
                  setDuplicateResult(null)
                  setIsEditOpen(true)
                }}
                className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-2 text-xs font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit Profile
              </button>
            )}
          </div>
        </div>

        {introFeedback && (
          <div role="status" className="rounded-ws-md border border-ws-border bg-ws-success-soft px-4 py-2.5 text-xs font-semibold text-ws-success">
            {introFeedback}
          </div>
        )}

        {/* LinkedIn-Style View-First Profile Hero */}
        <section className="overflow-hidden rounded-ws-lg border border-ws-border bg-ws-surface shadow-sm">
          <div className="h-24 bg-gradient-to-r from-brand-navy via-brand-navy-light to-slate-800 relative">
            <div className="absolute right-4 top-3 flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 backdrop-blur-sm px-2.5 py-1 text-[11px] font-semibold text-white">
                {connection.is_private ? (
                  <>
                    <Lock className="h-3 w-3" /> Private
                  </>
                ) : (
                  <>
                    <Globe className="h-3 w-3" /> Brokerage Network
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="px-6 pb-6">
            <div className="flex flex-col sm:flex-row sm:items-start gap-4">
              <div
                onClick={() => connection.picture_url && setEnlargedImage(connection.picture_url)}
                className={`relative z-10 -mt-10 h-20 w-20 rounded-2xl bg-ws-surface border border-ws-border ring-4 ring-white shadow-sm overflow-hidden flex items-center justify-center flex-shrink-0 group ${
                  connection.picture_url ? 'cursor-pointer' : ''
                }`}
              >
                {connection.picture_url ? (
                  <>
                    <img src={connection.picture_url} alt={connection.name} className="h-full w-full object-cover" />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 flex items-center justify-center transition-colors">
                      <ZoomIn className="h-4 w-4 text-white opacity-0 group-hover:opacity-100" />
                    </div>
                  </>
                ) : (
                  <div className="h-full w-full bg-ws-primary-soft flex items-center justify-center">
                    <User2 className="h-9 w-9 text-ws-primary" />
                  </div>
                )}
              </div>

              <div className="pt-1 sm:pt-3 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-bold text-ws-ink-strong tracking-tight">
                    {connection.name}
                  </h1>
                  <span className="rounded-full bg-ws-muted px-2.5 py-0.5 text-xs font-semibold text-ws-ink-subtle">
                    {formatTypeLabel(connection.type)}
                  </span>
                </div>
                <p className="mt-0.5 text-sm text-ws-ink-secondary">
                  {connection.title || formatTypeLabel(connection.type)}
                  {connection.company && slug ? (
                    <>
                      {' · '}
                      <Link
                        to={`/network/companies/${encodeURIComponent(slug)}`}
                        className="font-semibold text-ws-link hover:underline"
                      >
                        {connection.company}
                      </Link>
                    </>
                  ) : null}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ws-ink-muted">
                  {Number(connection.experience_rating || 0) > 0 && (
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                      {connection.experience_rating}/5 rating
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <TrendingUp className="h-3.5 w-3.5 text-ws-success" />
                    {connection.successful_referrals || 0} completed / {connection.total_referrals || 0} introductions
                  </span>
                  {isManager && (
                    <span>
                      Added by: {connection.created_by === user?.id ? 'You' : connection.owner_name || 'Workspace member'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Primary Action Bar */}
            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-ws-border-subtle pt-4">
              {primaryPhone && (
                <a
                  href={`tel:${primaryPhone}`}
                  className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-4 py-2 text-xs font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover"
                >
                  <Phone className="h-3.5 w-3.5" /> Call {primaryPhone}
                </a>
              )}
              {connection.email && (
                <a
                  href={`mailto:${connection.email}`}
                  className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border-input bg-ws-surface px-4 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover"
                >
                  <Mail className="h-3.5 w-3.5" /> Email
                </a>
              )}
              {websiteHref && (
                <a
                  href={websiteHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border-input bg-ws-surface px-4 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover"
                >
                  <Globe className="h-3.5 w-3.5" /> Visit Website
                  <ExternalLink className="h-3 w-3 opacity-70" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setIsIntroOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border-input bg-ws-surface px-3.5 py-2 text-xs font-semibold text-ws-link hover:bg-ws-hover cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" /> Create Introduction
              </button>
              <button
                type="button"
                onClick={() => void handleCopyCard()}
                className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-subtle px-3 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-ws-success" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy Card'}
              </button>
            </div>
          </div>
        </section>

        {/* Two-Column Body */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Left 2/3: Main Portal Content */}
          <div className="lg:col-span-2 space-y-6">
            {/* About & Notes */}
            <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-6 shadow-2xs space-y-4">
              <h2 className="text-sm font-bold text-ws-ink-strong">About & Notes</h2>
              {connection.notes || connection.experience_notes ? (
                <div className="space-y-4">
                  {connection.notes && (
                    <p className="text-sm leading-relaxed text-ws-ink-secondary whitespace-pre-line">
                      {connection.notes}
                    </p>
                  )}
                  {connection.experience_notes && (
                    <div className="rounded-ws-md border border-amber-200/70 bg-amber-50/70 p-4">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-amber-900 mb-1">
                        Experience Notes
                      </p>
                      <p className="text-sm text-amber-950 whitespace-pre-line">{connection.experience_notes}</p>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm italic text-ws-ink-muted">No notes added for this professional yet.</p>
              )}
            </section>

            {/* Colleagues at the same Company */}
            {slug && colleagues.length > 0 && (
              <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-6 shadow-2xs">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h2 className="text-sm font-bold text-ws-ink-strong flex items-center gap-2">
                    <Users className="h-4 w-4 text-ws-ink-subtle" />
                    Also at {connection.company} ({colleagues.length})
                  </h2>
                  <Link
                    to={`/network/companies/${encodeURIComponent(slug)}`}
                    className="text-xs font-semibold text-ws-link hover:underline"
                  >
                    View company page →
                  </Link>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {colleagues.slice(0, 4).map((colleague) => (
                    <Link
                      key={colleague.id}
                      to={`/network/${colleague.id}`}
                      className="flex items-center gap-3 rounded-ws-md border border-ws-border p-3 hover:border-ws-primary/40 hover:bg-ws-subtle transition-all"
                    >
                      <div className="h-9 w-9 rounded-full bg-ws-primary-soft flex items-center justify-center overflow-hidden flex-shrink-0">
                        {colleague.picture_url ? (
                          <img src={colleague.picture_url} alt={colleague.name} className="h-full w-full object-cover" />
                        ) : (
                          <User2 className="h-4 w-4 text-ws-primary" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ws-ink-strong truncate">{colleague.name}</p>
                        <p className="text-xs text-ws-ink-muted truncate">
                          {colleague.title || formatTypeLabel(colleague.type)}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Client Introductions & Reviews */}
            <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-6 shadow-2xs">
              <h2 className="mb-3 text-sm font-bold text-ws-ink-strong">
                Client Introductions & Experience ({relatedReferrals.length})
              </h2>
              <div className="space-y-3 max-h-[340px] overflow-auto pr-1">
                {relatedReferrals.length === 0 && (
                  <p className="text-sm text-ws-ink-muted">No introductions logged for this contact yet.</p>
                )}
                {relatedReferrals.map((r) => (
                  <div key={r.id} className="rounded-ws-md border border-ws-border-subtle bg-ws-subtle/60 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-ws-ink-strong">{r.client_name}</p>
                      <span className="rounded-full bg-ws-surface border border-ws-border px-2 py-0.5 text-[10px] uppercase font-bold text-ws-ink-subtle">
                        {r.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ws-ink-muted">
                      {formatDate(r.created_at)} • Sent by {r.sender_name || 'Unknown'} •{' '}
                      {r.referral_type === 'buy' ? 'Buying Client' : 'Selling Client'}
                    </p>
                    {r.experience_rating ? (
                      <p className="mt-1.5 text-xs font-semibold text-amber-700 inline-flex items-center gap-1">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-500" /> {r.experience_rating}/5
                      </p>
                    ) : null}
                    {r.experience_notes ? <p className="mt-1 text-xs text-ws-ink-secondary">{r.experience_notes}</p> : null}
                    {r.notes ? <p className="mt-1 text-xs text-ws-ink-muted">{r.notes}</p> : null}
                  </div>
                ))}
              </div>
            </section>

            {/* Connected Deals */}
            <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-6 shadow-2xs">
              <h2 className="mb-3 text-sm font-bold text-ws-ink-strong">
                Connected Deals ({relatedTransactions.length})
              </h2>
              <div className="space-y-3 max-h-[320px] overflow-auto pr-1">
                {relatedTransactions.length === 0 && (
                  <p className="text-sm text-ws-ink-muted">No connected deals detected yet.</p>
                )}
                {relatedTransactions.map((tx) => (
                  <Link
                    key={tx.id}
                    to={`/transactions/${tx.id}`}
                    className="block rounded-ws-md border border-ws-border-subtle p-3.5 hover:border-ws-primary/40 hover:bg-ws-subtle transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-ws-ink-strong">{tx.name}</p>
                      <span className="rounded-full bg-ws-muted px-2 py-0.5 text-[10px] font-bold uppercase text-ws-ink-subtle">
                        {tx.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ws-ink-muted">
                      Created {formatDate(tx.created_at)}
                      {tx.target_close_date ? ` • Target Close: ${formatDate(tx.target_close_date)}` : ''}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          </div>

          {/* Right 1/3: Direct Contact, Company Snapshot, Business Card */}
          <div className="space-y-4">
            {/* Company Snapshot Card */}
            {connection.company && slug && (
              <Link
                to={`/network/companies/${encodeURIComponent(slug)}`}
                className="block rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs hover:border-ws-primary/50 hover:shadow-sm transition-all"
              >
                <p className="text-[11px] font-bold uppercase tracking-wide text-ws-ink-subtle mb-3">
                  Company
                </p>
                <div className="flex items-center gap-3">
                  <CompanyLogo name={connection.company} logoUrl={logoUrl} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-ws-ink-strong truncate">{connection.company}</p>
                    <p className="text-xs text-ws-ink-muted mt-0.5">
                      {colleagues.length + 1} {colleagues.length === 0 ? 'contact' : 'contacts'} in network
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-xs font-semibold text-ws-link">Open Company Portal →</p>
              </Link>
            )}

            {/* Direct Contact Details */}
            <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs">
              <h3 className="text-xs font-bold uppercase tracking-wide text-ws-ink-subtle mb-3">
                Contact Information
              </h3>
              <dl className="space-y-3 text-sm">
                <div>
                  <dt className="text-[11px] text-ws-ink-muted">Email</dt>
                  <dd className="mt-0.5 break-all">
                    {connection.email ? (
                      <a href={`mailto:${connection.email}`} className="font-medium text-ws-link hover:underline">
                        {connection.email}
                      </a>
                    ) : (
                      <span className="italic text-ws-ink-muted">Not entered</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-ws-ink-muted">Phone</dt>
                  <dd className="mt-0.5">
                    {connection.phone ? (
                      <a href={`tel:${connection.phone}`} className="font-medium text-ws-link hover:underline">
                        {connection.phone}
                      </a>
                    ) : (
                      <span className="italic text-ws-ink-muted">Not entered</span>
                    )}
                  </dd>
                </div>
                {connection.telephone && connection.telephone !== connection.phone && (
                  <div>
                    <dt className="text-[11px] text-ws-ink-muted">Office Telephone</dt>
                    <dd className="mt-0.5">
                      <a href={`tel:${connection.telephone}`} className="font-medium text-ws-link hover:underline">
                        {connection.telephone}
                      </a>
                    </dd>
                  </div>
                )}
                {connection.fax && (
                  <div>
                    <dt className="text-[11px] text-ws-ink-muted">Fax</dt>
                    <dd className="mt-0.5 text-ws-ink-secondary">{connection.fax}</dd>
                  </div>
                )}
                {connection.poi && (
                  <div>
                    <dt className="text-[11px] text-ws-ink-muted">Point of Contact</dt>
                    <dd className="mt-0.5 text-ws-ink-secondary">{connection.poi}</dd>
                  </div>
                )}
                {websiteHref && (
                  <div>
                    <dt className="text-[11px] text-ws-ink-muted">Website</dt>
                    <dd className="mt-0.5 break-all">
                      <a
                        href={websiteHref}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-ws-link hover:underline"
                      >
                        {connection.website}
                        <ExternalLink className="h-3 w-3 flex-shrink-0" />
                      </a>
                    </dd>
                  </div>
                )}
                {connection.address && (
                  <div>
                    <dt className="text-[11px] text-ws-ink-muted">Address</dt>
                    <dd className="mt-0.5 text-ws-ink-secondary">
                      <span className="flex items-start gap-1.5">
                        <MapPin className="h-3.5 w-3.5 mt-0.5 text-ws-ink-muted flex-shrink-0" />
                        <span>{connection.address}</span>
                      </span>
                      {mapsHref && (
                        <a
                          href={mapsHref}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-block text-xs font-semibold text-ws-link hover:underline"
                        >
                          View on Maps →
                        </a>
                      )}
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            {/* Scanned Business Card */}
            {connection.business_card_key && (
              <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs">
                <h3 className="text-xs font-bold uppercase tracking-wide text-ws-ink-subtle mb-3">
                  Business Card
                </h3>
                <button
                  type="button"
                  onClick={() => setEnlargedImage(connection.business_card_key!)}
                  className="block w-full rounded-ws-md border border-ws-border bg-ws-subtle p-2 hover:border-ws-primary/40 transition-colors relative group cursor-pointer"
                >
                  <img
                    src={connection.business_card_key}
                    alt="Business card"
                    className="h-36 w-full rounded object-contain"
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/10 rounded-ws-md transition-colors">
                    <ZoomIn className="h-5 w-5 text-ws-ink opacity-0 group-hover:opacity-100" />
                  </span>
                </button>
              </section>
            )}

            {/* Deal Pipeline Breakdown */}
            {Object.keys(pipelineStats).length > 0 && (
              <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs">
                <h3 className="text-xs font-bold uppercase tracking-wide text-ws-ink-subtle mb-3">
                  Deal Pipeline Summary
                </h3>
                <div className="space-y-2">
                  {Object.entries(pipelineStats).map(([status, count]) => (
                    <div
                      key={status}
                      className="flex items-center justify-between rounded-ws-sm bg-ws-subtle px-3 py-2 text-xs"
                    >
                      <span className="font-medium capitalize text-ws-ink-secondary">
                        {status.replace('_', ' ')}
                      </span>
                      <span className="font-bold text-ws-ink-strong tabular-nums">{count}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>

      {/* Create Introduction Modal */}
      {isIntroOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Create Introduction"
            className="w-full max-w-md rounded-ws-lg bg-ws-surface p-6 shadow-2xl border border-ws-border"
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-ws-ink-strong">Create Introduction</h3>
                <p className="text-xs text-ws-ink-muted">Introduce a CRM client to {connection.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsIntroOpen(false)}
                className="rounded-ws-sm p-1 text-ws-ink-muted hover:bg-ws-hover cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSendIntroduction} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-ws-ink-subtle mb-1">Client *</label>
                <select
                  name="crm_contact_id"
                  required
                  className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-sm"
                >
                  <option value="">Select CRM contact…</option>
                  {crmContacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {`${c.first_name} ${c.last_name}`.trim()} {c.email ? `(${c.email})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ws-ink-subtle mb-1">Introduction Type</label>
                <select
                  name="referral_type"
                  defaultValue="buy"
                  className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-sm"
                >
                  <option value="buy">Buying Client</option>
                  <option value="sell">Selling Client</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ws-ink-subtle mb-1">Notes</label>
                <textarea
                  name="notes"
                  rows={3}
                  placeholder="Context for this introduction…"
                  className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsIntroOpen(false)}
                  className="rounded-ws-sm border border-ws-border px-4 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-ws-sm bg-ws-primary px-4 py-2 text-xs font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover cursor-pointer"
                >
                  Save Introduction
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Profile Modal (Owner / Broker / Admin only) */}
      {isEditOpen && canEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit Network Contact"
            className="w-full max-w-3xl rounded-ws-lg bg-ws-surface shadow-2xl max-h-[90vh] flex flex-col overflow-hidden border border-ws-border"
          >
            <div className="flex items-center justify-between border-b border-ws-border px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-ws-ink-strong">Edit Profile</h2>
                <p className="text-xs text-ws-ink-muted">Update contact details, photo, business card, or visibility.</p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditOpen(false)}
                className="rounded-ws-sm p-1.5 text-ws-ink-muted hover:bg-ws-hover cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-6 space-y-5">
              <DuplicateRecordNotice
                matches={duplicateResult?.key === JSON.stringify(form) ? duplicateResult.matches : []}
                kind="contact"
                busy={isSaving}
                existingLabel="Open existing contact"
                separateLabel="Keep this contact separate and save"
                onSeparate={() => void handleSave(true)}
                onUse={(match) => {
                  setIsEditOpen(false)
                  navigate(`/network/${match.id}`)
                }}
              />

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover">
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) void uploadPicture(file)
                    }}
                  />
                  {isUploadingPicture ? 'Uploading photo…' : 'Upload Profile Photo'}
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover">
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) void uploadBusinessCard(file)
                    }}
                  />
                  {isUploadingBusinessCard ? 'Uploading card…' : 'Upload Business Card'}
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-subtle">Name *</label>
                  <input
                    value={form.name || ''}
                    onChange={(e) => setForm((p) => (p ? { ...p, name: e.target.value } : p))}
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-subtle">Title</label>
                  <input
                    value={form.title || ''}
                    onChange={(e) => setForm((p) => (p ? { ...p, title: e.target.value } : p))}
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-subtle">Company</label>
                  <input
                    value={form.company || ''}
                    onChange={(e) => setForm((p) => (p ? { ...p, company: e.target.value } : p))}
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-subtle">Type</label>
                  <select
                    value={form.type || 'colleague'}
                    onChange={(e) => setForm((p) => (p ? { ...p, type: e.target.value } : p))}
                    className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  >
                    {types.map((t) => (
                      <option key={t} value={t}>
                        {formatTypeLabel(t)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-subtle">Email</label>
                  <input
                    value={form.email || ''}
                    onChange={(e) => setForm((p) => (p ? { ...p, email: e.target.value } : p))}
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-subtle">Phone</label>
                  <input
                    value={form.phone || ''}
                    onChange={(e) => setForm((p) => (p ? { ...p, phone: e.target.value } : p))}
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-subtle">Office Telephone</label>
                  <input
                    value={form.telephone || ''}
                    onChange={(e) => setForm((p) => (p ? { ...p, telephone: e.target.value } : p))}
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-subtle">Fax</label>
                  <input
                    value={form.fax || ''}
                    onChange={(e) => setForm((p) => (p ? { ...p, fax: e.target.value } : p))}
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-subtle">Website</label>
                  <input
                    value={form.website || ''}
                    onChange={(e) => setForm((p) => (p ? { ...p, website: e.target.value } : p))}
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-subtle">POC (Point of Contact)</label>
                  <input
                    value={form.poi || ''}
                    onChange={(e) => setForm((p) => (p ? { ...p, poi: e.target.value } : p))}
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-subtle">Address</label>
                  <input
                    value={form.address || ''}
                    onChange={(e) => setForm((p) => (p ? { ...p, address: e.target.value } : p))}
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ws-ink-subtle">Experience Rating (1–5)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={form.experience_rating ?? ''}
                    onChange={(e) =>
                      setForm((p) => (p ? { ...p, experience_rating: e.target.value ? Number(e.target.value) : null } : p))
                    }
                    className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-ws-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.is_private)}
                  onChange={(e) => setForm((p) => (p ? { ...p, is_private: e.target.checked } : p))}
                />
                Keep private (do not show in Brokerage Network)
              </label>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ws-ink-subtle">Experience Notes</label>
                <textarea
                  value={form.experience_notes || ''}
                  onChange={(e) => setForm((p) => (p ? { ...p, experience_notes: e.target.value } : p))}
                  rows={2}
                  className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ws-ink-subtle">Notes</label>
                <textarea
                  value={form.notes || ''}
                  onChange={(e) => setForm((p) => (p ? { ...p, notes: e.target.value } : p))}
                  rows={3}
                  className="w-full rounded-ws-sm border border-ws-border-input px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ws-ring"
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-ws-border bg-ws-subtle px-6 py-3.5">
              {isManager ? (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  disabled={isDeleting}
                  className="inline-flex items-center gap-1.5 rounded-ws-sm border border-red-200 bg-ws-danger-soft px-3 py-2 text-xs font-semibold text-ws-danger hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" /> {isDeleting ? 'Deleting…' : 'Delete'}
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditOpen(false)}
                  className="rounded-ws-sm border border-ws-border px-4 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-4 py-2 text-xs font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save Updates
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox */}
      {enlargedImage && (
        <div
          onClick={() => setEnlargedImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6 cursor-zoom-out"
        >
          <img
            src={enlargedImage}
            alt="Full preview"
            className="max-h-[85vh] max-w-[90vw] rounded-ws-lg object-contain shadow-2xl"
          />
        </div>
      )}
    </Layout>
  )
}
