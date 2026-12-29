import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Film,
  FlaskConical,
  Globe,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  MessageSquare,
  Palette,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Wand2,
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
  appendUtmParams,
  channelHandoffLink,
  detectClientPlatform,
  renderPersonalizedMessage,
  resolveProtocolAction,
  type ActionProtocol,
  type CampaignCompliance,
  type CampaignMediaAsset,
  type CampaignPack,
  type CampaignSubjectFields,
  type CampaignSubjectType,
  type CampaignType,
  type DestinationVersion,
  type LinkPreviewSnapshot,
  type OutreachRun,
  type ProtocolPreferences,
  type RunChannel,
} from '@/domain/outreach-protocols'
import {
  cleanSmartPunctuation,
  formatByteSize,
  moveUrlToEnd,
  type PreflightCheck,
  type PreviewChannel,
} from '@/domain/outreach-preview'

const CAMPAIGN_TYPES: {
  id: CampaignType
  label: string
  defaultPreview: PreviewChannel
  defaultSubjectType: CampaignSubjectType
  starterBody: string
  tokens: { label: string; token: string }[]
}[] = [
  {
    id: 'outreach',
    label: '1-to-1 Outreach',
    defaultPreview: 'whatsapp',
    defaultSubjectType: 'standalone',
    starterBody:
      'Hi {{first_name}}, quick update from {{agent.name}} at {{tenant.name}} — wanted to share this with you directly.',
    tokens: [
      { label: 'First Name', token: '{{first_name}}' },
      { label: 'Address', token: '{{listing.address}}' },
      { label: 'Price', token: '{{listing.price}}' },
      { label: 'Link', token: '{{campaign.link}}' },
      { label: 'My Name', token: '{{agent.name}}' },
    ],
  },
  {
    id: 'listing_promo',
    label: 'Listing Promo',
    defaultPreview: 'whatsapp',
    defaultSubjectType: 'listing',
    starterBody:
      'Hi {{first_name}}, just listed {{listing.address}} at {{listing.price}}! Thought you or your buyers might want an early look: {{campaign.link}}',
    tokens: [
      { label: 'First Name', token: '{{first_name}}' },
      { label: 'Address', token: '{{listing.address}}' },
      { label: 'Price', token: '{{listing.price}}' },
      { label: 'Neighborhood', token: '{{listing.neighborhood}}' },
      { label: 'Link', token: '{{campaign.link}}' },
      { label: 'My Name', token: '{{agent.name}}' },
    ],
  },
  {
    id: 'open_house',
    label: 'Open House',
    defaultPreview: 'sms',
    defaultSubjectType: 'open_house',
    starterBody:
      'Hi {{first_name}}, we are hosting an Open House at {{listing.address}} ({{listing.price}}) on {{event.date}} at {{event.time}}. RSVP & photos: {{campaign.link}}',
    tokens: [
      { label: 'First Name', token: '{{first_name}}' },
      { label: 'Address', token: '{{listing.address}}' },
      { label: 'Price', token: '{{listing.price}}' },
      { label: 'Date', token: '{{event.date}}' },
      { label: 'Time', token: '{{event.time}}' },
      { label: 'Link', token: '{{campaign.link}}' },
    ],
  },
  {
    id: 'market_report',
    label: 'Market Report',
    defaultPreview: 'email',
    defaultSubjectType: 'standalone',
    starterBody:
      'Hi {{first_name}}, here is our latest {{market.period}} market update for {{market.area}}. Happy to send a custom valuation for your property anytime: {{campaign.link}}',
    tokens: [
      { label: 'First Name', token: '{{first_name}}' },
      { label: 'Market Area', token: '{{market.area}}' },
      { label: 'Period', token: '{{market.period}}' },
      { label: 'Link', token: '{{campaign.link}}' },
      { label: 'My Name', token: '{{agent.name}}' },
    ],
  },
  {
    id: 'social',
    label: 'Social Post',
    defaultPreview: 'social',
    defaultSubjectType: 'listing',
    starterBody:
      'New to market in {{listing.neighborhood}}: {{listing.address}} offered at {{listing.price}}. DM or tap the link for full tour & private showing. Presented by {{tenant.name}}.',
    tokens: [
      { label: 'Address', token: '{{listing.address}}' },
      { label: 'Price', token: '{{listing.price}}' },
      { label: 'Neighborhood', token: '{{listing.neighborhood}}' },
      { label: 'Brokerage', token: '{{tenant.name}}' },
      { label: 'Link', token: '{{campaign.link}}' },
    ],
  },
  {
    id: 'paid_ad',
    label: 'Paid Ad Pack',
    defaultPreview: 'social',
    defaultSubjectType: 'listing',
    starterBody:
      'Discover {{listing.address}} in {{listing.neighborhood}} — {{listing.price}}. Schedule a private tour today with {{tenant.name}}.',
    tokens: [
      { label: 'Address', token: '{{listing.address}}' },
      { label: 'Price', token: '{{listing.price}}' },
      { label: 'Neighborhood', token: '{{listing.neighborhood}}' },
      { label: 'Brokerage', token: '{{tenant.name}}' },
    ],
  },
  {
    id: 'direct_mail',
    label: 'Direct Mail / Print',
    defaultPreview: 'print',
    defaultSubjectType: 'listing',
    starterBody:
      'Thinking of selling in {{listing.neighborhood}}? Scan the QR code to view {{listing.address}} ({{listing.price}}) and request a confidential home valuation from {{agent.name}} at {{tenant.name}}.',
    tokens: [
      { label: 'Address', token: '{{listing.address}}' },
      { label: 'Price', token: '{{listing.price}}' },
      { label: 'Neighborhood', token: '{{listing.neighborhood}}' },
      { label: 'My Name', token: '{{agent.name}}' },
      { label: 'Brokerage', token: '{{tenant.name}}' },
    ],
  },
  {
    id: 'recruiting',
    label: 'Recruiting / Network',
    defaultPreview: 'email',
    defaultSubjectType: 'standalone',
    starterBody:
      'Hi {{first_name}}, we are growing our {{recruiting.role}} team at {{tenant.name}}. Would love to connect for a quick confidential chat: {{campaign.link}}',
    tokens: [
      { label: 'First Name', token: '{{first_name}}' },
      { label: 'Role', token: '{{recruiting.role}}' },
      { label: 'Brokerage', token: '{{tenant.name}}' },
      { label: 'Link', token: '{{campaign.link}}' },
      { label: 'My Name', token: '{{agent.name}}' },
    ],
  },
  {
    id: 'other',
    label: 'Other',
    defaultPreview: 'whatsapp',
    defaultSubjectType: 'standalone',
    starterBody: 'Hi {{first_name}}, reaching out from {{agent.name}} at {{tenant.name}}.',
    tokens: [
      { label: 'First Name', token: '{{first_name}}' },
      { label: 'Address', token: '{{listing.address}}' },
      { label: 'Price', token: '{{listing.price}}' },
      { label: 'Link', token: '{{campaign.link}}' },
      { label: 'My Name', token: '{{agent.name}}' },
    ],
  },
]

interface ListingOption {
  id: string
  address: string
  price: string
  neighborhood: string
  url: string
}

interface TestContactOption {
  id: string
  name: string
  firstName: string
  phone: string
  email: string
}

interface DraftState {
  id: string | null
  title: string
  visibility: 'personal' | 'brokerage'
  campaignType: CampaignType
  subjectType: CampaignSubjectType
  subjectId: string
  subjectLabel: string
  subjectFields: CampaignSubjectFields
  status: 'draft' | 'ready' | 'archived'
  masterSubject: string
  masterBody: string
  variants: string[]
  primaryLinkUrl: string
  utmCampaign: string
  linkPreview: LinkPreviewSnapshot | null
  mediaAssets: CampaignMediaAsset[]
  destinationVersions: Record<string, DestinationVersion>
  compliance: CampaignCompliance
}

const emptyDraft = (): DraftState => ({
  id: null,
  title: '',
  visibility: 'personal',
  campaignType: 'outreach',
  subjectType: 'standalone',
  subjectId: '',
  subjectLabel: '',
  subjectFields: {},
  status: 'draft',
  masterSubject: '',
  masterBody:
    'Hi {{first_name}}, quick update from {{agent.name}} at {{tenant.name}} — wanted to share this with you directly.',
  variants: [],
  primaryLinkUrl: '',
  utmCampaign: '',
  linkPreview: null,
  mediaAssets: [],
  destinationVersions: {},
  compliance: { brokerageNameIncluded: true, fairHousingChecked: false, optOutFooterChecked: false },
})

function draftFromCampaign(c: CampaignPack): DraftState {
  return {
    id: c.id,
    title: c.title,
    visibility: c.visibility,
    campaignType: c.campaignType,
    subjectType: c.subjectType,
    subjectId: c.subjectId || '',
    subjectLabel: c.subjectLabel || '',
    subjectFields: {
      address: c.subjectFields?.address || c.subjectLabel || '',
      price: c.subjectFields?.price || '',
      beds: c.subjectFields?.beds || '',
      baths: c.subjectFields?.baths || '',
      neighborhood: c.subjectFields?.neighborhood || '',
      eventDate: c.subjectFields?.eventDate || '',
      eventTime: c.subjectFields?.eventTime || '',
      reportArea: c.subjectFields?.reportArea || '',
      reportPeriod: c.subjectFields?.reportPeriod || '',
      targetRole: c.subjectFields?.targetRole || '',
      ctaLabel: c.subjectFields?.ctaLabel || '',
    },
    status: c.status,
    masterSubject: c.masterSubject || '',
    masterBody: c.masterBody || '',
    variants: c.variants || [],
    primaryLinkUrl: c.primaryLinkUrl || '',
    utmCampaign: c.utmCampaign || '',
    linkPreview: c.linkPreview || null,
    mediaAssets: c.mediaAssets || [],
    destinationVersions: c.destinationVersions || {},
    compliance: c.compliance || {},
  }
}

function formatPriceValue(raw: unknown): string {
  if (raw == null || raw === '') return ''
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return '$' + raw.toLocaleString('en-US')
  }
  const s = String(raw).trim()
  if (/^\d+(\.\d+)?$/.test(s)) return '$' + Number(s).toLocaleString('en-US')
  return s
}

export function CampaignStudioPage() {
  const { id: routeCampaignId } = useParams<{ id?: string }>()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user, branding } = useAuth()
  const isManager = user?.role === 'admin' || user?.role === 'broker'

  const launchSourceBook = searchParams.get('sourceBook') as OutreachRun['sourceBook'] | null
  const launchSelectionToken = searchParams.get('selectionToken') || ''
  const launchCardIds = searchParams.get('cardIds') ? searchParams.get('cardIds')!.split(',').filter(Boolean) : []
  const launchMailingListId = searchParams.get('mailingListId') || ''
  const launchCount = Number(searchParams.get('count') || 0)
  const returnToRunId = searchParams.get('returnToRun') || ''
  const hasPendingAudience = !!(launchSelectionToken || launchCardIds.length || launchMailingListId)

  const isNewMode = location.pathname.endsWith('/campaigns/new') || searchParams.get('new') === '1'
  const isComposerView = !!routeCampaignId || isNewMode || hasPendingAudience

  const [hubTab, setHubTab] = useState<'packs' | 'runs'>('packs')
  const [packsFilter, setPacksFilter] = useState<'active' | 'archived'>('active')
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1)
  const [showGuide, setShowGuide] = useState(false)
  const [showVariants, setShowVariants] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [showListingBindForOutreach, setShowListingBindForOutreach] = useState(false)

  const [loading, setLoading] = useState(true)
  const [campaigns, setCampaigns] = useState<CampaignPack[]>([])
  const [archivedCampaigns, setArchivedCampaigns] = useState<CampaignPack[]>([])
  const [runs, setRuns] = useState<OutreachRun[]>([])
  const [listings, setListings] = useState<ListingOption[]>([])
  const [protocols, setProtocols] = useState<ActionProtocol[]>([])
  const [prefs, setPrefs] = useState<ProtocolPreferences>({
    preferredLlmSlug: 'llm_chatgpt',
    defaultPaceCap: 100,
    defaultCooldownDays: 7,
  })
  const [draft, setDraft] = useState<DraftState>(emptyDraft)
  const [previewChannel, setPreviewChannel] = useState<PreviewChannel>('whatsapp')
  const [saving, setSaving] = useState(false)
  const [inspecting, setInspecting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [publishingAssetId, setPublishingAssetId] = useState<string | null>(null)
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [canvaInput, setCanvaInput] = useState('')
  const [launchChannel, setLaunchChannel] = useState<RunChannel>('sms')
  const [launchCooldown, setLaunchCooldown] = useState(7)
  const [launchPaceCap, setLaunchPaceCap] = useState(100)
  const [launchingRun, setLaunchingRun] = useState(false)

  // Step 3: Test Send to Self + Optional Sample Contact Picker
  const [testTargetMode, setTestTargetMode] = useState<'self' | 'contact'>('self')
  const [testSelfName, setTestSelfName] = useState('')
  const [testSelfPhone, setTestSelfPhone] = useState('')
  const [testSelfEmail, setTestSelfEmail] = useState('')
  const [contactSearch, setContactSearch] = useState('')
  const [contactOptions, setContactOptions] = useState<TestContactOption[]>([])
  const [searchingContacts, setSearchingContacts] = useState(false)
  const [selectedTestContact, setSelectedTestContact] = useState<TestContactOption | null>(null)

  // Inline Edit Run modal state on Hub
  const [editingRun, setEditingRun] = useState<OutreachRun | null>(null)
  const [editRunCampaignId, setEditRunCampaignId] = useState('')
  const [editRunChannel, setEditRunChannel] = useState<RunChannel>('sms')
  const [editRunCooldown, setEditRunCooldown] = useState(7)
  const [editRunPace, setEditRunPace] = useState(100)
  const [savingRunEdit, setSavingRunEdit] = useState(false)

  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (user) {
      setTestSelfName((prev) => prev || user.name || 'Me')
      setTestSelfPhone((prev) => prev || user.phone || '')
      setTestSelfEmail((prev) => prev || user.email || '')
    }
  }, [user?.name, user?.phone, user?.email])

  const notify = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text })
    window.setTimeout(() => setToast((prev) => (prev?.text === text ? null : prev)), 5000)
  }, [])

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const [cmpData, archData, protoData, runsData, listingsData] = await Promise.all([
        apiFetch('/api/campaigns'),
        apiFetch('/api/campaigns?status=archived').catch(() => ({ campaigns: [] })),
        apiFetch('/api/protocols'),
        apiFetch('/api/outreach/runs').catch(() => ({ runs: [] })),
        apiFetch('/api/listings?limit=50').catch(() => null),
      ])
      const list: CampaignPack[] = cmpData?.campaigns || []
      setCampaigns(list)
      setArchivedCampaigns(archData?.campaigns || [])
      setProtocols(protoData?.protocols || [])
      if (protoData?.preferences) {
        setPrefs(protoData.preferences)
        setLaunchCooldown(protoData.preferences.defaultCooldownDays)
        setLaunchPaceCap(protoData.preferences.defaultPaceCap)
      }
      setRuns(runsData?.runs || [])

      const rawListings = Array.isArray(listingsData?.listings)
        ? listingsData.listings
        : Array.isArray(listingsData)
          ? listingsData
          : []
      const mappedListings: ListingOption[] = rawListings
        .map((l: any) => {
          const id = String(l.id || l.listingId || '')
          const address = String(l.address || l.unparsedAddress || l.streetAddress || l.title || '').trim()
          if (!id || !address) return null
          return {
            id,
            address,
            price: formatPriceValue(l.listPrice ?? l.price ?? l.askingPrice),
            neighborhood: String(l.neighborhood || l.city || l.borough || '').trim(),
            url: String(l.tourUrl || l.publicUrl || l.shareUrl || `${window.location.origin}/p/${encodeURIComponent(id)}`),
          }
        })
        .filter((x: ListingOption | null): x is ListingOption => Boolean(x))
      setListings(mappedListings)

      if (routeCampaignId) {
        const match = list.find((c) => c.id === routeCampaignId)
        if (match) {
          setDraft(draftFromCampaign(match))
          setShowVariants(match.variants.length > 0)
        } else {
          const single = await apiFetch(`/api/campaigns/${routeCampaignId}`).catch(() => null)
          if (single?.campaign) {
            setDraft(draftFromCampaign(single.campaign))
            setShowVariants((single.campaign.variants || []).length > 0)
          }
        }
      } else if (isNewMode) {
        setDraft(emptyDraft())
        setWizardStep(1)
      } else if (hasPendingAudience && list.length > 0 && !draft.id) {
        setDraft(draftFromCampaign(list[0]))
      }
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Unable to load Campaign Studio')
    } finally {
      setLoading(false)
    }
  }, [routeCampaignId, isNewMode, hasPendingAudience, notify])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  // Optional Contact Search for Step 3 Test / Live Personalization Preview
  useEffect(() => {
    if (!isComposerView || testTargetMode !== 'contact') return
    const q = contactSearch.trim()
    const timer = window.setTimeout(async () => {
      setSearchingContacts(true)
      try {
        const qs = new URLSearchParams({ page: '1', limit: '15' })
        if (q) qs.set('q', q)
        const res = await apiFetch(`/api/contacts?${qs.toString()}`).catch(() => null)
        const raw = Array.isArray(res?.contacts) ? res.contacts : []
        setContactOptions(
          raw.map((c: any) => ({
            id: c.id,
            name: [c.first_name, c.last_name].filter(Boolean).join(' ') || c.email || c.phone || 'Contact',
            firstName: c.first_name || '',
            phone: c.phone || '',
            email: c.email || '',
          })),
        )
      } finally {
        setSearchingContacts(false)
      }
    }, 250)
    return () => window.clearTimeout(timer)
  }, [isComposerView, testTargetMode, contactSearch])

  const updateSubjectFields = (patch: Partial<CampaignSubjectFields>) => {
    setDraft((prev) => {
      const nextFields = { ...prev.subjectFields, ...patch }
      return {
        ...prev,
        subjectFields: nextFields,
        subjectLabel: patch.address !== undefined ? patch.address : prev.subjectLabel,
      }
    })
  }

  const handleCampaignTypeChange = (nextType: CampaignType) => {
    const meta = CAMPAIGN_TYPES.find((t) => t.id === nextType)
    setDraft((prev) => ({
      ...prev,
      campaignType: nextType,
      subjectType: meta?.defaultSubjectType || prev.subjectType,
    }))
    if (meta?.defaultPreview) setPreviewChannel(meta.defaultPreview)
  }

  const handleBindListing = (listingId: string) => {
    const chosen = listings.find((l) => l.id === listingId)
    if (!chosen) {
      setDraft((prev) => ({ ...prev, subjectId: '' }))
      return
    }
    setDraft((prev) => ({
      ...prev,
      subjectType: prev.campaignType === 'open_house' ? 'open_house' : 'listing',
      subjectId: chosen.id,
      subjectLabel: chosen.address,
      subjectFields: {
        ...prev.subjectFields,
        address: chosen.address,
        price: chosen.price || prev.subjectFields.price || '',
        neighborhood: chosen.neighborhood || prev.subjectFields.neighborhood || '',
      },
      primaryLinkUrl: chosen.url || prev.primaryLinkUrl,
    }))
    notify('ok', `Bound listing "${chosen.address}" — address, price, and link updated.`)
  }

  const currentTypeMeta = useMemo(
    () => CAMPAIGN_TYPES.find((t) => t.id === draft.campaignType) || CAMPAIGN_TYPES[0],
    [draft.campaignType],
  )

  const currentOverride = draft.destinationVersions[previewChannel] || {}

  const updateOverride = (patch: Partial<DestinationVersion>) => {
    setDraft((prev) => ({
      ...prev,
      destinationVersions: {
        ...prev.destinationVersions,
        [previewChannel]: {
          ...(prev.destinationVersions[previewChannel] || {}),
          ...patch,
        },
      },
    }))
  }

  const effectiveLinkUrl = useMemo(() => {
    const raw = currentOverride.linkUrl?.trim() || draft.primaryLinkUrl.trim()
    if (!raw) return ''
    return draft.utmCampaign
      ? appendUtmParams(raw, { source: previewChannel, medium: 'outreach', campaign: draft.utmCampaign })
      : raw
  }, [currentOverride.linkUrl, draft.primaryLinkUrl, draft.utmCampaign, previewChannel])

  // Detect which placeholder tags are currently used in the message/subject so they are ALWAYS editable!
  const combinedTemplateText = `${draft.masterSubject} ${draft.masterBody} ${currentOverride.body || ''}`
  const usesListingTags = /\{\{\s*listing\./.test(combinedTemplateText)
  const usesEventTags = /\{\{\s*event\./.test(combinedTemplateText)
  const usesMarketTags = /\{\{\s*market\./.test(combinedTemplateText)
  const usesRecruitingTags = /\{\{\s*recruiting\./.test(combinedTemplateText)

  const activePreviewPerson = useMemo(() => {
    if (testTargetMode === 'contact' && selectedTestContact) {
      return {
        name: selectedTestContact.name,
        firstName: selectedTestContact.firstName || selectedTestContact.name.split(' ')[0] || 'Alex',
        lastName: selectedTestContact.name.split(' ').slice(1).join(' '),
        phone: selectedTestContact.phone || '',
        email: selectedTestContact.email || '',
      }
    }
    const selfName = testSelfName.trim() || user?.name || 'Alex Sample'
    return {
      name: selfName,
      firstName: selfName.split(' ')[0] || 'Alex',
      lastName: selfName.split(' ').slice(1).join(' '),
      phone: testSelfPhone.trim() || user?.phone || '',
      email: testSelfEmail.trim() || user?.email || '',
    }
  }, [testTargetMode, selectedTestContact, testSelfName, testSelfPhone, testSelfEmail, user])

  const sampleContext = useMemo(
    () => ({
      person: activePreviewPerson,
      listing: {
        id: draft.subjectId || undefined,
        address: draft.subjectFields.address || draft.subjectLabel || '[Property Address]',
        price: draft.subjectFields.price || '[Price]',
        beds: draft.subjectFields.beds || '',
        baths: draft.subjectFields.baths || '',
        neighborhood: draft.subjectFields.neighborhood || '[Neighborhood]',
        url: effectiveLinkUrl,
      },
      event: {
        date: draft.subjectFields.eventDate || '[Event Date]',
        time: draft.subjectFields.eventTime || '[Event Time]',
      },
      market: {
        area: draft.subjectFields.reportArea || draft.subjectFields.neighborhood || '[Market Area]',
        period: draft.subjectFields.reportPeriod || '[Report Period]',
      },
      recruiting: {
        role: draft.subjectFields.targetRole || '[Role]',
      },
      agent: {
        name: user?.name || 'Agent',
        phone: user?.phone || '',
        email: user?.email || '',
        title: user?.title || 'Licensed Real Estate Salesperson',
      },
      tenant: {
        name: branding?.companyName || 'Prime America Real Estate',
      },
      asset: {
        canvaLink: draft.mediaAssets.find((m) => m.canvaLink)?.canvaLink || canvaInput || '',
      },
      campaign: {
        title: draft.title || 'New Real Estate Update',
        subject: currentOverride.subject || draft.masterSubject || draft.title,
        message: currentOverride.body || draft.masterBody,
        link: effectiveLinkUrl,
      },
    }),
    [
      activePreviewPerson,
      draft.subjectId,
      draft.subjectFields,
      draft.subjectLabel,
      draft.title,
      draft.masterSubject,
      draft.masterBody,
      draft.mediaAssets,
      currentOverride.subject,
      currentOverride.body,
      effectiveLinkUrl,
      user,
      branding,
      canvaInput,
    ],
  )

  const renderedPreviewText = useMemo(() => {
    const base = currentOverride.body?.trim() || draft.masterBody
    const withLink =
      effectiveLinkUrl && !base.includes(draft.primaryLinkUrl.trim()) && !base.includes('{{campaign.link}}')
        ? `${base.trim()}\n\n${effectiveLinkUrl}`.trim()
        : base
    return renderPersonalizedMessage(withLink, sampleContext)
  }, [currentOverride.body, draft.masterBody, draft.primaryLinkUrl, effectiveLinkUrl, sampleContext])

  const renderedPreviewSubject = useMemo(
    () => renderPersonalizedMessage(currentOverride.subject?.trim() || draft.masterSubject || draft.title, sampleContext),
    [currentOverride.subject, draft.masterSubject, draft.title, sampleContext],
  )

  const saveCampaign = async (silent = false): Promise<CampaignPack | null> => {
    const title = draft.title.trim() || 'Untitled Campaign Pack'
    setSaving(true)
    try {
      const payload = {
        title,
        visibility: draft.visibility,
        campaignType: draft.campaignType,
        subjectType: draft.subjectType,
        subjectId: draft.subjectId || null,
        subjectLabel: draft.subjectFields.address || draft.subjectLabel || '',
        subjectFields: draft.subjectFields,
        status: draft.status,
        masterSubject: draft.masterSubject,
        masterBody: draft.masterBody,
        variants: draft.variants.filter((v) => v.trim()),
        primaryLinkUrl: draft.primaryLinkUrl.trim() || null,
        utmCampaign: draft.utmCampaign.trim() || null,
        linkPreview: draft.linkPreview,
        mediaAssets: draft.mediaAssets,
        destinationVersions: draft.destinationVersions,
        compliance: draft.compliance,
      }
      const res = draft.id
        ? await apiFetch(`/api/campaigns/${draft.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : await apiFetch('/api/campaigns', { method: 'POST', body: JSON.stringify(payload) })
      const saved: CampaignPack = res.campaign
      setDraft(draftFromCampaign(saved))
      setCampaigns((prev) => {
        const exists = prev.some((c) => c.id === saved.id)
        return exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...prev]
      })
      if (!routeCampaignId && !hasPendingAudience) {
        navigate(`/marketing/campaigns/${saved.id}`, { replace: true })
      }
      if (!silent) notify('ok', 'Campaign Pack saved.')
      return saved
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Unable to save Campaign Pack')
      return null
    } finally {
      setSaving(false)
    }
  }

  const duplicateCampaign = async (id: string) => {
    try {
      const res = await apiFetch(`/api/campaigns/${id}/duplicate`, { method: 'POST' })
      if (res?.campaign) {
        setCampaigns((prev) => [res.campaign, ...prev])
        notify('ok', `Duplicated "${res.campaign.title}".`)
        navigate(`/marketing/campaigns/${res.campaign.id}`)
      }
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Unable to duplicate pack')
    }
  }

  const archiveCampaign = async (c: CampaignPack) => {
    if (!(await confirmAction({ title: 'Archive campaign?', message: `Archive "${c.title}"? You can restore it anytime from Archived.`, confirmLabel: 'Archive' }))) return
    try {
      await apiFetch(`/api/campaigns/${c.id}`, { method: 'DELETE' })
      setCampaigns((prev) => prev.filter((item) => item.id !== c.id))
      setArchivedCampaigns((prev) => [{ ...c, status: 'archived' }, ...prev])
      notify('ok', `Archived "${c.title}".`)
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Unable to archive pack')
    }
  }

  const restoreCampaign = async (c: CampaignPack) => {
    try {
      const res = await apiFetch(`/api/campaigns/${c.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'draft' }),
      })
      setArchivedCampaigns((prev) => prev.filter((item) => item.id !== c.id))
      if (res?.campaign) setCampaigns((prev) => [res.campaign, ...prev])
      notify('ok', `Restored "${c.title}".`)
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Unable to restore pack')
    }
  }

  const permanentDeleteCampaign = async (c: CampaignPack) => {
    if (!(await confirmAction(`Permanently delete "${c.title}"? This cannot be undone.`))) return
    try {
      await apiFetch(`/api/campaigns/${c.id}?permanent=1`, { method: 'DELETE' })
      setCampaigns((prev) => prev.filter((item) => item.id !== c.id))
      setArchivedCampaigns((prev) => prev.filter((item) => item.id !== c.id))
      notify('ok', `Permanently deleted "${c.title}".`)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unable to delete pack'
      if (msg.includes('outreach run')) {
        if (await confirmAction(`${msg}\n\nDelete both "${c.title}" AND its outreach runs permanently? (Confirmed CRM activity logs stay intact.)`)) {
          try {
            await apiFetch(`/api/campaigns/${c.id}?permanent=1&deleteRuns=1`, { method: 'DELETE' })
            setCampaigns((prev) => prev.filter((item) => item.id !== c.id))
            setArchivedCampaigns((prev) => prev.filter((item) => item.id !== c.id))
            setRuns((prev) => prev.filter((r) => r.campaignId !== c.id))
            notify('ok', `Permanently deleted "${c.title}" and its attached runs.`)
          } catch (e2) {
            notify('err', e2 instanceof Error ? e2.message : 'Unable to delete pack')
          }
        }
      } else {
        notify('err', msg)
      }
    }
  }

  const openRunEditor = (r: OutreachRun) => {
    setEditingRun(r)
    setEditRunCampaignId(r.campaignId)
    setEditRunChannel(r.channel)
    setEditRunCooldown(r.cooldownDays)
    setEditRunPace(r.dailyPaceCap)
  }

  const saveRunEdit = async () => {
    if (!editingRun) return
    setSavingRunEdit(true)
    try {
      const res = await apiFetch(`/api/outreach/runs/${editingRun.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          campaignId: editRunCampaignId,
          channel: editRunChannel,
          cooldownDays: editRunCooldown,
          dailyPaceCap: editRunPace,
        }),
      })
      if (res?.run) setRuns((prev) => prev.map((r) => (r.id === res.run.id ? res.run : r)))
      setEditingRun(null)
      notify('ok', res?.reevaluated ? 'Run updated and remaining contacts re-checked.' : 'Outreach Run updated.')
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Unable to update run')
    } finally {
      setSavingRunEdit(false)
    }
  }

  const deleteRun = async (r: OutreachRun) => {
    if (!(await confirmAction(`Delete "${r.campaignTitle || 'Outreach Run'}"? Confirmed CRM history stays intact.`))) return
    try {
      await apiFetch(`/api/outreach/runs/${r.id}`, { method: 'DELETE' })
      setRuns((prev) => prev.filter((item) => item.id !== r.id))
      notify('ok', 'Outreach run removed.')
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Unable to delete run')
    }
  }

  const handleInspectLink = async (forceRefresh = false) => {
    const targetUrl = (currentOverride.linkUrl || draft.primaryLinkUrl).trim()
    if (!targetUrl) {
      notify('err', 'Paste an HTTPS link first to inspect its preview card.')
      return
    }
    setInspecting(true)
    try {
      const res = await apiFetch('/api/outreach/preview-link', {
        method: 'POST',
        body: JSON.stringify({ url: targetUrl, forceRefresh }),
      })
      setDraft((prev) => ({ ...prev, linkPreview: res.preview }))
      notify('ok', res.cached ? 'Verified preview card loaded.' : 'Live link preview verified.')
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Unable to inspect link')
    } finally {
      setInspecting(false)
    }
  }

  const handleUploadMedia = async (file?: File) => {
    if (!file) return
    let campaignId = draft.id
    if (!campaignId) {
      const saved = await saveCampaign(true)
      if (!saved) return
      campaignId = saved.id
    }
    setUploading(true)
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await fetch(`/api/campaigns/${campaignId}/media`, {
        method: 'POST',
        credentials: 'include',
        body: form,
      })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Upload failed')
      setDraft((prev) => ({ ...prev, mediaAssets: json.data.mediaAssets }))
      notify('ok', `Uploaded ${file.name}. Enable "Public Link Card" so SMS & WhatsApp show a rich preview!`)
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Unable to upload file')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const handleTogglePublicMedia = async (asset: CampaignMediaAsset, publish: boolean) => {
    let campaignId = draft.id
    if (!campaignId) {
      const saved = await saveCampaign(true)
      if (!saved) return
      campaignId = saved.id
    }
    setPublishingAssetId(asset.id)
    try {
      const res = await apiFetch(`/api/campaigns/${campaignId}/media/${asset.id}/publish`, {
        method: 'POST',
        body: JSON.stringify({
          publish,
          title: draft.title || asset.name,
          description: draft.masterSubject || '',
        }),
      })
      setDraft((prev) => ({
        ...prev,
        mediaAssets: res.mediaAssets || prev.mediaAssets,
        primaryLinkUrl: publish && !prev.primaryLinkUrl && res.publicShareUrl ? res.publicShareUrl : prev.primaryLinkUrl,
        linkPreview: publish && res.linkPreview && !prev.primaryLinkUrl ? res.linkPreview : prev.linkPreview,
      }))
      notify(
        'ok',
        publish
          ? 'Public Media Card Link created! SMS & WhatsApp will now render a rich thumbnail and full player.'
          : 'Public Media Card Link revoked immediately.',
      )
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Unable to update public link')
    } finally {
      setPublishingAssetId(null)
    }
  }

  const handleUsePublicLinkInMessage = (asset: CampaignMediaAsset) => {
    if (!asset.publicShareUrl) return
    setDraft((prev) => ({
      ...prev,
      primaryLinkUrl: asset.publicShareUrl!,
      linkPreview: {
        url: asset.publicShareUrl!,
        canonicalUrl: asset.publicShareUrl!,
        httpStatus: 200,
        title: prev.title || asset.name,
        description: prev.masterSubject || 'Shared Property Media',
        siteName: new URL(asset.publicShareUrl!).hostname,
        imageUrl: asset.kind === 'image' ? `${asset.publicShareUrl}/file` : null,
        imageMime: asset.kind === 'image' ? asset.mime : null,
        imageBytes: asset.kind === 'image' ? asset.bytes : null,
        imageWidth: asset.width ?? null,
        imageHeight: asset.height ?? null,
        videoUrl: asset.kind === 'video' ? `${asset.publicShareUrl}/file` : null,
        twitterCard: asset.kind === 'image' ? 'summary_large_image' : 'summary',
        internalDomain: true,
        internalAuthority: 'verified_public',
        fetchedAt: new Date().toISOString(),
        error: null,
      },
    }))
    notify('ok', 'Set Public Media Card Link as the campaign link.')
  }

  const handleAttachCanvaLink = () => {
    const clean = canvaInput.trim()
    if (!clean.startsWith('https://')) {
      notify('err', 'Enter a valid https:// Canva template URL.')
      return
    }
    const asset: CampaignMediaAsset = {
      id: `canva_${Date.now()}`,
      name: 'Canva Template',
      kind: 'canva_link',
      mime: 'text/html',
      bytes: null,
      url: clean,
      canvaLink: clean,
    }
    setDraft((prev) => ({ ...prev, mediaAssets: [...prev.mediaAssets, asset] }))
    setCanvaInput('')
    notify('ok', 'Canva template linked.')
  }

  const runExternalProtocol = async (protocol: ActionProtocol) => {
    const action = resolveProtocolAction(protocol, sampleContext, detectClientPlatform())
    if (!action.ok) {
      notify('err', action.error || 'Protocol cannot run with current inputs.')
      return
    }
    if (action.clipboardText && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(action.clipboardText)
      } catch {
        // non-fatal
      }
    }
    if ((action.mode === 'uri_template' || action.mode === 'clipboard_open') && action.url) {
      window.open(action.url, '_blank', 'noopener,noreferrer')
      notify(
        'ok',
        action.mode === 'clipboard_open'
          ? `Copied facts/prompt & opened ${protocol.name}. Paste directly into the app.`
          : `Opened ${protocol.name} (client PII excluded).`,
      )
    }
  }

  // Safe Test-Send to Self (never logs CRM activity or triggers cooldown)
  const handleTestSend = async (ch: 'sms' | 'whatsapp' | 'email' | 'share') => {
    const targetPhone = activePreviewPerson.phone
    const targetEmail = activePreviewPerson.email
    if (ch === 'share') {
      const firstMedia = draft.mediaAssets.find((m) => m.kind !== 'canva_link')
      const res = await shareMediaWithText({
        mediaUrl: firstMedia?.url || null,
        mediaName: firstMedia?.name,
        mediaMime: firstMedia?.mime,
        title: renderedPreviewSubject || draft.title || undefined,
        text: renderedPreviewText,
        linkUrl: firstMedia?.publicShareUrl || effectiveLinkUrl || null,
      })
      notify('ok', res.message)
      return
    }
    const href = channelHandoffLink(
      { phone: targetPhone, email: targetEmail },
      ch,
      { subject: renderedPreviewSubject, body: renderedPreviewText },
      detectClientPlatform(),
    )
    if (!href) {
      notify(
        'err',
        ch === 'email'
          ? 'Enter your test email address above to run an email test.'
          : 'Enter your test phone number above (e.g., +12125550199) to send a test.',
      )
      return
    }
    if (href.startsWith('https://')) window.open(href, '_blank', 'noopener,noreferrer')
    else window.location.href = href
    notify('ok', `Opened test ${ch.toUpperCase()} for ${activePreviewPerson.name} (no CRM activity logged).`)
  }

  const handleRemediate = (rem: NonNullable<PreflightCheck['remediation']>) => {
    if (rem === 'clean_smart_quotes') {
      if (currentOverride.body) updateOverride({ body: cleanSmartPunctuation(currentOverride.body) })
      else setDraft((prev) => ({ ...prev, masterBody: cleanSmartPunctuation(prev.masterBody) }))
      notify('ok', 'Cleaned smart quotes for 160-char GSM-7 SMS.')
    } else if (rem === 'move_url_to_end') {
      const targetUrl = draft.primaryLinkUrl.trim()
      if (targetUrl) {
        if (currentOverride.body) updateOverride({ body: moveUrlToEnd(currentOverride.body, targetUrl) })
        else setDraft((prev) => ({ ...prev, masterBody: moveUrlToEnd(prev.masterBody, targetUrl) }))
        notify('ok', 'Moved URL to end for iMessage rich card.')
      }
    } else if (rem === 'convert_video_to_link') {
      updateOverride({ attachmentMode: 'hosted_link' })
      notify('ok', 'Switched to Hosted Link Card mode.')
    } else if (rem === 'use_document_mode') {
      updateOverride({ attachmentMode: 'document' })
      notify('ok', 'Switched WhatsApp to Document mode.')
    } else if (rem === 'refresh_preview') {
      handleInspectLink(true)
    }
  }

  const handleLaunchRun = async () => {
    if (!hasPendingAudience) {
      await saveCampaign(true)
      navigate('/contacts')
      return
    }
    const saved = await saveCampaign(true)
    if (!saved) return
    setLaunchingRun(true)
    try {
      const res = await apiFetch('/api/outreach/runs', {
        method: 'POST',
        body: JSON.stringify({
          campaignId: saved.id,
          channel: launchChannel,
          sourceBook: launchSourceBook || (launchMailingListId ? 'crm_list' : 'business'),
          selectionToken: launchSelectionToken || undefined,
          cardIds: launchCardIds.length ? launchCardIds : undefined,
          mailingListId: launchMailingListId || undefined,
          cooldownDays: launchCooldown,
          dailyPaceCap: launchPaceCap,
        }),
      })
      navigate(`/marketing/runs/${res.run.id}`, { state: { breakdown: res.breakdown } })
    } catch (e) {
      notify('err', e instanceof Error ? e.message : 'Unable to start Outreach Run')
    } finally {
      setLaunchingRun(false)
    }
  }

  const preferredLlm = useMemo(
    () =>
      protocols.find((p) => p.slug === prefs.preferredLlmSlug) ||
      protocols.find((p) => p.category === 'ai_assist') ||
      null,
    [protocols, prefs.preferredLlmSlug],
  )
  const canvaProtocol = useMemo(() => protocols.find((p) => p.slug === 'creative_canva') || null, [protocols])
  const externalProtocols = useMemo(() => protocols.filter((p) => p.category !== 'channel'), [protocols])

  const displayedPacks = packsFilter === 'archived' ? archivedCampaigns : campaigns

  // ── VIEW 1: CALM OUTREACH HUB (Library of Packs + Editable Runs) ───────────
  if (!isComposerView) {
    return (
      <Layout title="Campaign Studio & Outreach">
        <OutreachGuideModal open={showGuide} onClose={() => setShowGuide(false)} />

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Campaign Studio &amp; Outreach</h2>
            <p className="text-sm text-gray-500">
              Reusable Campaign Packs and resumable Rapid-Send Runs — zero copy-paste, live previews on every channel.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              <BookOpen className="h-3.5 w-3.5 text-brand-navy" /> How It Works
            </button>
            <button
              type="button"
              onClick={() => navigate('/settings?tab=protocols')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              <Settings className="h-3.5 w-3.5" /> Protocols &amp; LLM
            </button>
            <button
              type="button"
              data-agent-action="new-campaign"
              onClick={() => navigate('/marketing/campaigns/new')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light"
            >
              <Plus className="h-3.5 w-3.5" /> New Campaign Pack
            </button>
          </div>
        </div>

        {toast && (
          <div
            role="status"
            className={`mb-4 rounded-xl px-4 py-2.5 text-xs font-medium border ${
              toast.kind === 'err' ? 'bg-red-50 text-red-800 border-red-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* Simple 2-Tab Switcher */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setHubTab('packs')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                hubTab === 'packs' ? 'bg-brand-navy text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Layers className="h-3.5 w-3.5" /> Campaign Packs ({campaigns.length})
            </button>
            <button
              type="button"
              onClick={() => setHubTab('runs')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                hubTab === 'runs' ? 'bg-brand-navy text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Send className="h-3.5 w-3.5" /> Outreach Runs ({runs.length})
            </button>
            {hubTab === 'packs' && (
              <div className="ml-2 flex rounded-lg border border-gray-200 bg-white overflow-hidden text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setPacksFilter('active')}
                  className={`px-2.5 py-1.5 ${packsFilter === 'active' ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
                >
                  Active ({campaigns.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPacksFilter('archived')}
                  className={`px-2.5 py-1.5 ${packsFilter === 'archived' ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
                >
                  Archived ({archivedCampaigns.length})
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => navigate('/contacts')}
            className="text-xs font-semibold text-brand-navy hover:underline"
          >
            Select contacts in Address Book →
          </button>
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-gray-500">Loading workspace outreach…</div>
        ) : hubTab === 'packs' ? (
          displayedPacks.length === 0 ? (
            <div className="rounded-2xl border border-gray-100 bg-white p-10 text-center shadow-card space-y-3">
              <Sparkles className="h-8 w-8 text-brand-gold mx-auto" />
              <h3 className="text-base font-bold text-gray-900">
                {packsFilter === 'archived' ? 'No archived packs' : 'Create your first reusable Campaign Pack'}
              </h3>
              <p className="text-xs text-gray-500 max-w-md mx-auto">
                {packsFilter === 'archived'
                  ? 'Archived packs appear here so you can restore or permanently delete them.'
                  : 'Write a listing promo, open house invite, or sphere follow-up once — preview it across every channel, test it on your own phone, then launch in minutes.'}
              </p>
              {packsFilter === 'active' && (
                <div className="flex justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowGuide(true)}
                    className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Read 60s Guide
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/marketing/campaigns/new')}
                    className="rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light"
                  >
                    + New Campaign Pack
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {displayedPacks.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl border border-gray-100 bg-white p-4 shadow-card flex flex-col justify-between gap-3 hover:border-brand-navy/30 transition-colors"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-gray-900 line-clamp-1">{c.title}</h3>
                      <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-gray-600">
                        {c.campaignType.replace('_', ' ')}
                      </span>
                    </div>
                    {c.subjectFields?.address && (
                      <p className="mt-1 text-[11px] font-semibold text-brand-navy truncate">
                        {c.subjectFields.address}
                        {c.subjectFields.price ? ` · ${c.subjectFields.price}` : ''}
                      </p>
                    )}
                    <p className="mt-1.5 text-xs text-gray-600 line-clamp-2 whitespace-pre-wrap">
                      {c.masterBody || 'No message body yet.'}
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] font-semibold text-gray-500">
                      {c.mediaAssets.length > 0 && (
                        <span className="rounded-md bg-blue-50 text-blue-700 px-2 py-0.5">
                          {c.mediaAssets.length} media
                        </span>
                      )}
                      {c.primaryLinkUrl && (
                        <span className="rounded-md bg-emerald-50 text-emerald-700 px-2 py-0.5">Link attached</span>
                      )}
                      {c.variants.length > 0 && (
                        <span className="rounded-md bg-purple-50 text-purple-700 px-2 py-0.5">
                          +{c.variants.length} variations
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1.5 border-t border-gray-100 pt-3">
                    {packsFilter === 'archived' ? (
                      <button
                        type="button"
                        onClick={() => restoreCampaign(c)}
                        className="inline-flex items-center gap-1 rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-navy-light"
                      >
                        <RotateCcw className="h-3 w-3" /> Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => navigate(`/marketing/campaigns/${c.id}`)}
                        className="inline-flex items-center gap-1 rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-navy-light"
                      >
                        <Pencil className="h-3 w-3" /> Edit &amp; Test
                      </button>
                    )}
                    <div className="flex items-center gap-1">
                      {packsFilter === 'active' && (
                        <>
                          <button
                            type="button"
                            title="Duplicate pack"
                            onClick={() => duplicateCampaign(c.id)}
                            className="rounded-lg border border-gray-200 p-1.5 text-gray-600 hover:bg-gray-50"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Archive pack"
                            onClick={() => archiveCampaign(c)}
                            className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:text-amber-700 hover:bg-amber-50"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        title="Delete permanently"
                        aria-label={`Delete ${c.title} permanently`}
                        onClick={() => permanentDeleteCampaign(c)}
                        className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : runs.length === 0 ? (
          <div className="rounded-2xl border border-gray-100 bg-white p-10 text-center shadow-card space-y-3">
            <Send className="h-8 w-8 text-brand-navy mx-auto" />
            <h3 className="text-base font-bold text-gray-900">No Outreach Runs yet</h3>
            <p className="text-xs text-gray-500 max-w-md mx-auto">
              Select any contacts in <strong>Address Book</strong> or a <strong>CRM Mailing List</strong> and click <strong>Start Outreach</strong> to launch a resumable Rapid-Send Run.
            </p>
            <button
              type="button"
              onClick={() => navigate('/contacts')}
              className="rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light"
            >
              Open Address Book
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {runs.map((r) => {
              const done = r.sentCount + r.skippedCount + r.optedOutCount
              const pct = r.eligibleCount ? Math.min(100, Math.round((done / r.eligibleCount) * 100)) : 100
              return (
                <div
                  key={r.id}
                  className="rounded-2xl border border-gray-100 bg-white p-4 shadow-card flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-gray-900 truncate">{r.campaignTitle || 'Outreach Run'}</h3>
                      <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-gray-700">
                        {r.channel} · {r.status}
                      </span>
                      <span className="text-[11px] text-gray-400">
                        Book: {r.sourceBook} · Pace cap: {r.dailyPaceCap}/day
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full max-w-md rounded-full bg-gray-100 overflow-hidden">
                      <div className="h-full bg-brand-navy" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-gray-500">
                      {r.sentCount} sent · {r.skippedCount} skipped · {r.optedOutCount} opted out · {done}/{r.eligibleCount} eligible
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => navigate(`/marketing/runs/${r.id}`)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light"
                    >
                      <Play className="h-3.5 w-3.5" /> {r.status === 'completed' ? 'View Summary' : 'Resume Run'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openRunEditor(r)}
                      className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      aria-label="Delete run"
                      onClick={() => deleteRun(r)}
                      className="rounded-xl border border-gray-200 p-2 text-gray-500 hover:text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Edit Run Modal */}
        {editingRun && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-gray-900">Edit Outreach Run</h3>
                <button type="button" onClick={() => setEditingRun(null)} className="text-gray-400 hover:text-gray-700">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">Campaign Pack</label>
                  <select
                    value={editRunCampaignId}
                    onChange={(e) => setEditRunCampaignId(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm bg-white"
                  >
                    {campaigns.map((c) => (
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
                    value={editRunChannel}
                    onChange={(e) => setEditRunChannel(e.target.value as RunChannel)}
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
                      value={editRunPace}
                      onChange={(e) => setEditRunPace(Number(e.target.value) || 100)}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Cooldown (Days)</label>
                    <input
                      type="number"
                      min={0}
                      max={90}
                      value={editRunCooldown}
                      onChange={(e) => setEditRunCooldown(Number(e.target.value) || 0)}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRun(null)}
                  className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingRunEdit}
                  onClick={saveRunEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light disabled:opacity-60"
                >
                  {savingRunEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save Run
                </button>
              </div>
            </div>
          </div>
        )}
      </Layout>
    )
  }

  // ── VIEW 2: GUIDED 4-STEP CAMPAIGN COMPOSER + STICKY PREVIEW ──────────────
  const showPropertyBlock =
    ['listing_promo', 'open_house', 'social', 'paid_ad', 'direct_mail'].includes(draft.campaignType) ||
    usesListingTags ||
    showListingBindForOutreach

  return (
    <Layout title={draft.id ? `Edit: ${draft.title}` : 'New Campaign Pack'}>
      <OutreachGuideModal open={showGuide} onClose={() => setShowGuide(false)} />

      <div data-agent-surface="campaign-composer">
        {/* Clean Header */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate(returnToRunId ? `/marketing/runs/${returnToRunId}` : '/marketing/campaigns')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> {returnToRunId ? 'Back to Run' : 'All Packs & Runs'}
            </button>
            <div>
              <h2 className="text-base font-bold text-gray-900">
                {draft.title.trim() || (draft.id ? 'Edit Campaign Pack' : 'New Campaign Pack')}
              </h2>
              <p className="text-xs text-gray-500">4 steps: Write &amp; Bind → Media &amp; Preview → Test to Self → Save &amp; Send</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              <BookOpen className="h-3.5 w-3.5 text-brand-navy" /> Guide
            </button>
            <button
              type="button"
              data-agent-action="save-campaign"
              disabled={saving}
              onClick={() => saveCampaign(false)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Pack
            </button>
          </div>
        </div>

        {toast && (
          <div
            role="status"
            className={`mb-4 rounded-xl px-4 py-2.5 text-xs font-medium border ${
              toast.kind === 'err' ? 'bg-red-50 text-red-800 border-red-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* Pending Audience Quick Switcher & Launch Bar */}
        {hasPendingAudience && (
          <div className="mb-4 rounded-2xl border border-brand-gold/40 bg-amber-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-brand-navy">
                Launching for {launchCount ? `${launchCount.toLocaleString()} selected contacts` : 'selected audience'}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <select
                  aria-label="Choose saved Campaign Pack"
                  value={draft.id || ''}
                  onChange={(e) => {
                    const found = campaigns.find((c) => c.id === e.target.value)
                    if (found) setDraft(draftFromCampaign(found))
                    else setDraft(emptyDraft())
                  }}
                  className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-800"
                >
                  <option value="">+ New Campaign Pack</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      Pack: {c.title}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Run channel"
                  value={launchChannel}
                  onChange={(e) => {
                    const ch = e.target.value as RunChannel
                    setLaunchChannel(ch)
                    if (ch === 'sms' || ch === 'whatsapp' || ch === 'email') setPreviewChannel(ch)
                  }}
                  className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-800"
                >
                  <option value="sms">SMS / iMessage</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="email">Email</option>
                  <option value="call">Phone Call</option>
                </select>
                <label className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-600">
                  Cooldown
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={launchCooldown}
                    onChange={(e) => setLaunchCooldown(Number(e.target.value) || 0)}
                    className="w-10 text-right font-semibold text-gray-900 focus:outline-none"
                  />
                  d
                </label>
              </div>
            </div>
            <button
              type="button"
              data-agent-action="launch-run"
              disabled={launchingRun}
              onClick={handleLaunchRun}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-navy-light disabled:opacity-60"
            >
              {launchingRun ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Launch Rapid-Send Run
            </button>
          </div>
        )}

        {/* 4-Step Clean Stepper */}
        <div className="mb-5 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { num: 1 as const, label: '1. Write & Bind' },
            { num: 2 as const, label: '2. Media & Preview' },
            { num: 3 as const, label: '3. Test Send' },
            { num: 4 as const, label: '4. Save & Launch' },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => setWizardStep(s.num)}
              className={`rounded-xl px-3 py-2.5 text-xs font-bold transition-colors border text-center ${
                wizardStep === s.num
                  ? 'bg-brand-navy text-white border-brand-navy shadow-sm'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Main 2-Column Layout: Clean Step Card on Left, Sticky Live Preview on Right */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-7 space-y-4">
            {/* STEP 1: ADAPTIVE WRITE & PLACEHOLDER BINDING */}
            {wizardStep === 1 && (
              <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-card space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Campaign Name</label>
                    <input
                      data-agent-field="campaign-title"
                      value={draft.title}
                      onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                      placeholder={`e.g., ${currentTypeMeta.label} — Queens / Manhattan`}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-brand-navy focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">Campaign Type</label>
                    <select
                      value={draft.campaignType}
                      onChange={(e) => handleCampaignTypeChange(e.target.value as CampaignType)}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm bg-white"
                    >
                      {CAMPAIGN_TYPES.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Adaptive Campaign-Type Details & Editable Placeholder Values */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-brand-navy flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5" />
                      {currentTypeMeta.label} Details &amp; Merge Tag Values
                    </span>
                    <div className="flex items-center gap-2">
                      {!showPropertyBlock && (
                        <button
                          type="button"
                          onClick={() => setShowListingBindForOutreach(true)}
                          className="text-[11px] font-semibold text-brand-navy hover:underline"
                        >
                          + Bind a Listing
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((p) => ({ ...p, masterBody: currentTypeMeta.starterBody }))
                          notify('ok', `Loaded starter message for ${currentTypeMeta.label}.`)
                        }}
                        className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-100"
                      >
                        Use Starter Copy
                      </button>
                    </div>
                  </div>

                  {/* Live Listing Picker + Editable Address / Price / Neighborhood */}
                  {showPropertyBlock && (
                    <div className="space-y-2.5">
                      {listings.length > 0 && (
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                            Pick from Live Listings (auto-fills Address, Price &amp; Link)
                          </label>
                          <select
                            value={draft.subjectId}
                            onChange={(e) => handleBindListing(e.target.value)}
                            className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="">— Enter property details manually or choose a listing —</option>
                            {listings.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.address}
                                {l.price ? ` · ${l.price}` : ''}
                                {l.neighborhood ? ` (${l.neighborhood})` : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">
                            Property Address <code className="text-[10px] text-gray-400">{'{{listing.address}}'}</code>
                          </label>
                          <input
                            value={draft.subjectFields.address || ''}
                            onChange={(e) => updateSubjectFields({ address: e.target.value })}
                            placeholder="e.g., 420 Park Ave, Unit 12B"
                            className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">
                            Price <code className="text-[10px] text-gray-400">{'{{listing.price}}'}</code>
                          </label>
                          <input
                            value={draft.subjectFields.price || ''}
                            onChange={(e) => updateSubjectFields({ price: e.target.value })}
                            placeholder="e.g., $1,250,000"
                            className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">
                            Neighborhood <code className="text-[10px] text-gray-400">{'{{listing.neighborhood}}'}</code>
                          </label>
                          <input
                            value={draft.subjectFields.neighborhood || ''}
                            onChange={(e) => updateSubjectFields({ neighborhood: e.target.value })}
                            placeholder="e.g., Astoria, Queens"
                            className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Open House Date & Time */}
                  {(draft.campaignType === 'open_house' || usesEventTags) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">
                          Open House Date <code className="text-[10px] text-gray-400">{'{{event.date}}'}</code>
                        </label>
                        <input
                          value={draft.subjectFields.eventDate || ''}
                          onChange={(e) => updateSubjectFields({ eventDate: e.target.value })}
                          placeholder="e.g., Sunday, Jan 4"
                          className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">
                          Open House Time <code className="text-[10px] text-gray-400">{'{{event.time}}'}</code>
                        </label>
                        <input
                          value={draft.subjectFields.eventTime || ''}
                          onChange={(e) => updateSubjectFields({ eventTime: e.target.value })}
                          placeholder="e.g., 1:00 PM – 3:00 PM"
                          className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  )}

                  {/* Market Report Area & Period */}
                  {(draft.campaignType === 'market_report' || usesMarketTags) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">
                          Market Area <code className="text-[10px] text-gray-400">{'{{market.area}}'}</code>
                        </label>
                        <input
                          value={draft.subjectFields.reportArea || ''}
                          onChange={(e) => updateSubjectFields({ reportArea: e.target.value })}
                          placeholder="e.g., Queens & Long Island"
                          className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">
                          Period <code className="text-[10px] text-gray-400">{'{{market.period}}'}</code>
                        </label>
                        <input
                          value={draft.subjectFields.reportPeriod || ''}
                          onChange={(e) => updateSubjectFields({ reportPeriod: e.target.value })}
                          placeholder="e.g., Q4 2026"
                          className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                  )}

                  {/* Recruiting Target Role */}
                  {(draft.campaignType === 'recruiting' || usesRecruitingTags) && (
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">
                        Target Role / Team <code className="text-[10px] text-gray-400">{'{{recruiting.role}}'}</code>
                      </label>
                      <input
                        value={draft.subjectFields.targetRole || ''}
                        onChange={(e) => updateSubjectFields({ targetRole: e.target.value })}
                        placeholder="e.g., Licensed Real Estate Salesperson"
                        className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  )}

                  {/* Headline / Placement for Social, Paid Ads, Direct Mail, Market Report */}
                  {['social', 'paid_ad', 'direct_mail', 'market_report', 'recruiting'].includes(draft.campaignType) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">
                          {draft.campaignType === 'direct_mail'
                            ? 'Postcard Headline'
                            : draft.campaignType === 'paid_ad'
                              ? 'Ad Headline'
                              : 'Subject / Headline'}
                        </label>
                        <input
                          value={draft.masterSubject}
                          onChange={(e) => setDraft((p) => ({ ...p, masterSubject: e.target.value }))}
                          placeholder="Headline shown in Email, Ad, or Postcard…"
                          className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      {(draft.campaignType === 'social' || draft.campaignType === 'paid_ad') && (
                        <div>
                          <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">Ad / Post Aspect Ratio</label>
                          <select
                            value={currentOverride.placement || 'feed_1_1'}
                            onChange={(e) => {
                              setPreviewChannel('social')
                              updateOverride({ placement: e.target.value as DestinationVersion['placement'] })
                            }}
                            className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="feed_1_1">Square Feed (1:1)</option>
                            <option value="portrait_4_5">Portrait Feed (4:5)</option>
                            <option value="story_9_16">Reels / Story / Shorts (9:16)</option>
                            <option value="landscape_16_9">Landscape / YouTube (16:9)</option>
                          </select>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Message Body + Adaptive Token Chips */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-semibold text-gray-600">Message</label>
                    <div className="flex flex-wrap gap-1">
                      {currentTypeMeta.tokens.map((t) => (
                        <button
                          key={t.token}
                          type="button"
                          onClick={() => setDraft((p) => ({ ...p, masterBody: `${p.masterBody} ${t.token}`.trim() }))}
                          className="rounded-md bg-gray-100 px-2 py-0.5 text-[10px] font-mono font-semibold text-gray-700 hover:bg-gray-200"
                        >
                          +{t.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={5}
                    data-agent-field="campaign-body"
                    value={draft.masterBody}
                    onChange={(e) => setDraft((p) => ({ ...p, masterBody: e.target.value }))}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm leading-relaxed focus:border-brand-navy focus:outline-none"
                  />
                </div>

                {/* Simple BYO Free LLM Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 px-3.5 py-2.5">
                  <div className="flex items-center gap-2 text-xs text-indigo-900">
                    <Wand2 className="h-4 w-4 text-indigo-600 shrink-0" />
                    <span>Need help writing or 3 variations?</span>
                    <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                      <ShieldCheck className="h-3 w-3" /> Client PII protected
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {preferredLlm && (
                      <button
                        type="button"
                        onClick={() => runExternalProtocol(preferredLlm)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-navy-light"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-brand-gold" />
                        {preferredLlm.name.replace(' (Free Browser)', '')}
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate('/settings?tab=protocols')}
                      className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                    >
                      Switch LLM
                    </button>
                  </div>
                </div>

                {/* Primary Link + Inspect */}
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Listing / Landing Link <code className="text-[10px] text-gray-400">{'{{campaign.link}}'}</code>
                  </label>
                  <div className="flex gap-2">
                    <input
                      data-agent-field="campaign-link"
                      value={draft.primaryLinkUrl}
                      onChange={(e) => setDraft((p) => ({ ...p, primaryLinkUrl: e.target.value }))}
                      placeholder="https://forsale.tours/... or listing URL (or enable Public Media Card in Step 2)"
                      className="flex-1 rounded-xl border border-gray-200 px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={inspecting || !draft.primaryLinkUrl.trim()}
                      onClick={() => handleInspectLink(false)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                    >
                      {inspecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                      Inspect Link
                    </button>
                  </div>
                </div>

                {/* Collapsible Variations */}
                <div className="border-t border-gray-100 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowVariants((v) => !v)}
                    className="flex w-full items-center justify-between text-xs font-bold text-gray-700"
                  >
                    <span>Message Variations ({draft.variants.length}) — Optional for 500+ Sends</span>
                    {showVariants ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                  {showVariants && (
                    <div className="mt-3 space-y-2">
                      {draft.variants.map((v, idx) => (
                        <div key={idx} className="flex gap-2 items-start">
                          <textarea
                            rows={2}
                            value={v}
                            placeholder={`Variation ${idx + 2}…`}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                variants: p.variants.map((item, i) => (i === idx ? e.target.value : item)),
                              }))
                            }
                            className="flex-1 rounded-xl border border-gray-200 px-3 py-2 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setDraft((p) => ({ ...p, variants: p.variants.filter((_, i) => i !== idx) }))}
                            className="rounded-lg p-2 text-gray-400 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, variants: [...p.variants, ''] }))}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Variation
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => setWizardStep(2)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light"
                  >
                    Next: Media &amp; Preview <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </section>
            )}

            {/* STEP 2: MEDIA, CANVA & PREVIEW */}
            {wizardStep === 2 && (
              <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-card space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-gray-900">Attach Photos, Videos, PDFs, or Canva</h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Upload once, then turn on <strong>Public Link Card</strong> (best for SMS &amp; WhatsApp rich thumbnails + HD video), or use <strong>Share File + Text</strong> on mobile / <strong>Copy Image</strong> on desktop.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,application/pdf"
                    className="hidden"
                    onChange={(e) => handleUploadMedia(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light disabled:opacity-60"
                  >
                    {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                    Upload Photo / Video / PDF
                  </button>
                  {canvaProtocol && (
                    <button
                      type="button"
                      onClick={() => runExternalProtocol(canvaProtocol)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                    >
                      <Palette className="h-3.5 w-3.5 text-purple-600" />
                      Open in Canva
                      <ExternalLink className="h-3 w-3 opacity-60" />
                    </button>
                  )}
                </div>

                <div className="flex gap-2">
                  <input
                    value={canvaInput}
                    onChange={(e) => setCanvaInput(e.target.value)}
                    placeholder="Optional: paste a Canva design link (https://www.canva.com/design/...)"
                    className="flex-1 rounded-xl border border-gray-200 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAttachCanvaLink}
                    className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Link Canva
                  </button>
                </div>

                {draft.mediaAssets.length > 0 && (
                  <div className="space-y-2.5">
                    {draft.mediaAssets.map((m) => (
                      <div key={m.id} className="rounded-xl border border-gray-200 bg-gray-50/70 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {m.kind === 'video' ? (
                              <Film className="h-4 w-4 text-blue-600 shrink-0" />
                            ) : m.kind === 'canva_link' ? (
                              <Palette className="h-4 w-4 text-purple-600 shrink-0" />
                            ) : (
                              <ImageIcon className="h-4 w-4 text-emerald-600 shrink-0" />
                            )}
                            <span className="truncate text-xs font-bold text-gray-900">{m.name}</span>
                            <span className="text-[11px] text-gray-500 shrink-0">
                              {m.bytes ? formatByteSize(m.bytes) : m.kind}
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-label={`Remove ${m.name}`}
                            onClick={() =>
                              setDraft((p) => ({ ...p, mediaAssets: p.mediaAssets.filter((x) => x.id !== m.id) }))
                            }
                            className="text-gray-400 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {m.r2Key && (
                            <button
                              type="button"
                              disabled={publishingAssetId === m.id}
                              onClick={() => handleTogglePublicMedia(m, !m.publicShareUrl)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition-colors ${
                                m.publicShareUrl
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                  : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-100'
                              }`}
                            >
                              {publishingAssetId === m.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Globe className="h-3 w-3" />
                              )}
                              {m.publicShareUrl ? 'Public Link Card ON (Revoke)' : 'Enable Public Link Card'}
                            </button>
                          )}
                          {m.publicShareUrl && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleUsePublicLinkInMessage(m)}
                                className="inline-flex items-center gap-1 rounded-lg bg-brand-navy px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-navy-light"
                              >
                                <Check className="h-3 w-3" /> Use in Message
                              </button>
                              <a
                                href={m.publicShareUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50"
                              >
                                Open Card <ExternalLink className="h-3 w-3" />
                              </a>
                            </>
                          )}
                          {m.kind === 'image' && (
                            <button
                              type="button"
                              onClick={async () => {
                                const r = await copyImageToClipboard(m.url)
                                notify(r.ok ? 'ok' : 'err', r.message)
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50"
                            >
                              <Copy className="h-3 w-3" /> Copy Image
                            </button>
                          )}
                          {m.r2Key && (
                            <a
                              href={m.url}
                              download={m.name}
                              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50"
                            >
                              <Download className="h-3 w-3" /> Download
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {draft.linkPreview && (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 border border-gray-200 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-800 truncate">{draft.linkPreview.title}</p>
                      <p className="text-[11px] text-gray-500">
                        Verified ({draft.linkPreview.internalAuthority.replace('_', ' ')})
                        {draft.linkPreview.imageBytes != null ? ` · og:image ${formatByteSize(draft.linkPreview.imageBytes)}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleInspectLink(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-[11px] font-semibold text-gray-700"
                    >
                      <RefreshCw className="h-3 w-3" /> Re-check
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setWizardStep(1)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setWizardStep(3)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light"
                  >
                    Next: Test Send <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </section>
            )}

            {/* STEP 3: TEST SEND TO MYSELF + OPTIONAL SAMPLE CONTACT PICKER */}
            {wizardStep === 3 && (
              <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-card space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                      <FlaskConical className="h-4 w-4 text-brand-navy" /> Test Send Before Going Live (Optional)
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Send a real test to your own phone or email — or optionally pick a CRM contact to preview exact personalization. Test sends never log CRM activity or trigger cooldowns.
                    </p>
                  </div>
                </div>

                {/* Mode Switcher: Myself vs Optional CRM Contact */}
                <div className="flex rounded-xl border border-gray-200 overflow-hidden text-xs font-semibold max-w-md">
                  <button
                    type="button"
                    onClick={() => setTestTargetMode('self')}
                    className={`flex-1 py-2 px-3 ${testTargetMode === 'self' ? 'bg-brand-navy text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
                  >
                    Send Test to Myself
                  </button>
                  <button
                    type="button"
                    onClick={() => setTestTargetMode('contact')}
                    className={`flex-1 py-2 px-3 ${testTargetMode === 'contact' ? 'bg-brand-navy text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
                  >
                    Preview / Test Optional Contact
                  </button>
                </div>

                {testTargetMode === 'self' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-gray-200 bg-gray-50/70 p-3.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">Test Name</label>
                      <input
                        value={testSelfName}
                        onChange={(e) => setTestSelfName(e.target.value)}
                        placeholder="Your Name"
                        className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">My Phone (SMS / WhatsApp)</label>
                      <input
                        value={testSelfPhone}
                        onChange={(e) => setTestSelfPhone(e.target.value)}
                        placeholder="+12125550199"
                        className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-600 mb-1">My Email</label>
                      <input
                        value={testSelfEmail}
                        onChange={(e) => setTestSelfEmail(e.target.value)}
                        placeholder="you@primeamericany.com"
                        className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3.5 space-y-2.5">
                    <div className="relative">
                      <Search className="h-3.5 w-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        value={contactSearch}
                        onChange={(e) => setContactSearch(e.target.value)}
                        placeholder="Search your CRM contacts by name, phone, or email (optional)…"
                        className="w-full rounded-lg border border-gray-200 bg-white pl-8 pr-3 py-1.5 text-xs"
                      />
                    </div>
                    {selectedTestContact && (
                      <div className="flex items-center justify-between rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-900">
                        <span className="flex items-center gap-1.5 font-semibold">
                          <UserCheck className="h-3.5 w-3.5" />
                          Selected: {selectedTestContact.name} ({selectedTestContact.phone || selectedTestContact.email || 'no destination'})
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedTestContact(null)}
                          className="text-emerald-700 hover:underline text-[11px]"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                    <div className="max-h-36 overflow-y-auto divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
                      {searchingContacts ? (
                        <p className="p-3 text-xs text-gray-400">Searching contacts…</p>
                      ) : contactOptions.length === 0 ? (
                        <p className="p-3 text-xs text-gray-400">No contacts found.</p>
                      ) : (
                        contactOptions.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedTestContact(c)}
                            className={`w-full px-3 py-2 text-left text-xs hover:bg-gray-50 flex items-center justify-between ${
                              selectedTestContact?.id === c.id ? 'bg-brand-navy/5 font-bold' : ''
                            }`}
                          >
                            <span className="truncate text-gray-800">{c.name}</span>
                            <span className="text-[11px] text-gray-500 truncate ml-2">{c.phone || c.email || '—'}</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* 1-Click Test Launch Buttons */}
                <div className="space-y-2">
                  <p className="text-xs font-bold text-gray-800">
                    Test Now for <span className="text-brand-navy">{activePreviewPerson.name}</span>:
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() => handleTestSend('sms')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-navy px-3 py-2.5 text-xs font-semibold text-white hover:bg-brand-navy-light"
                    >
                      <MessageSquare className="h-3.5 w-3.5" /> Test SMS
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTestSend('whatsapp')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> Test WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTestSend('email')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs font-semibold text-gray-800 hover:bg-gray-50"
                    >
                      <Mail className="h-3.5 w-3.5" /> Test Email
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTestSend('share')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-xs font-semibold text-gray-800 hover:bg-gray-50"
                    >
                      <Share2 className="h-3.5 w-3.5" /> Share File
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setWizardStep(2)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setWizardStep(4)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light"
                  >
                    Next: Save &amp; Launch <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </section>
            )}

            {/* STEP 4: SAVE, ADVANCED (COLLAPSED) & LAUNCH */}
            {wizardStep === 4 && (
              <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-card space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-gray-900">Ready to Save &amp; Launch</h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Save this Campaign Pack so you can reuse it across Address Book selections, CRM Mailing Lists, Social, or Ads.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Email Subject / Ad Headline (optional for SMS/WhatsApp)
                  </label>
                  <input
                    value={draft.masterSubject}
                    onChange={(e) => setDraft((p) => ({ ...p, masterSubject: e.target.value }))}
                    placeholder="e.g., Private preview: 420 Park Ave before Sunday's open house"
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
                  />
                </div>

                {/* Collapsible Advanced Options */}
                <div className="rounded-xl border border-gray-200 bg-gray-50/50 p-3.5">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="flex w-full items-center justify-between text-xs font-bold text-gray-800"
                  >
                    <span>Advanced Options (Channel Overrides, UTM, External Ads, Visibility, NY Compliance)</span>
                    {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>

                  {showAdvanced && (
                    <div className="mt-4 space-y-4 border-t border-gray-200 pt-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-gray-600 mb-1">UTM Campaign Tag</label>
                          <input
                            value={draft.utmCampaign}
                            onChange={(e) => setDraft((p) => ({ ...p, utmCampaign: e.target.value }))}
                            placeholder="e.g., spring_open_house"
                            className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-xs bg-white"
                          />
                        </div>
                        {isManager && (
                          <div>
                            <label className="block text-xs font-semibold text-gray-600 mb-1">Visibility</label>
                            <select
                              value={draft.visibility}
                              onChange={(e) => setDraft((p) => ({ ...p, visibility: e.target.value as 'personal' | 'brokerage' }))}
                              className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-xs bg-white"
                            >
                              <option value="personal">Personal Pack</option>
                              <option value="brokerage">Brokerage Shared Pack</option>
                            </select>
                          </div>
                        )}
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-bold text-gray-700">
                          Override for <span className="uppercase">{previewChannel}</span>
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {previewChannel === 'email' && (
                            <input
                              value={currentOverride.preheader || ''}
                              onChange={(e) => updateOverride({ preheader: e.target.value })}
                              placeholder="Email inbox preheader (≤ 90 chars)…"
                              className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs bg-white"
                            />
                          )}
                          {(previewChannel === 'whatsapp' || previewChannel === 'sms' || previewChannel === 'email') && (
                            <select
                              value={currentOverride.attachmentMode || 'inline'}
                              onChange={(e) => updateOverride({ attachmentMode: e.target.value as DestinationVersion['attachmentMode'] })}
                              className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs bg-white"
                            >
                              <option value="inline">Media mode: Inline attachment</option>
                              <option value="hosted_link">Media mode: Hosted Link Card</option>
                              {previewChannel === 'whatsapp' && (
                                <option value="document">Media mode: WhatsApp Document</option>
                              )}
                            </select>
                          )}
                        </div>
                        <textarea
                          rows={2}
                          value={currentOverride.body || ''}
                          onChange={(e) => updateOverride({ body: e.target.value })}
                          placeholder={`Optional ${previewChannel.toUpperCase()}-only body override…`}
                          className="w-full rounded-xl border border-gray-200 px-3 py-1.5 text-xs bg-white"
                        />
                      </div>

                      <div className="flex flex-wrap gap-2 items-center">
                        <span className="text-xs font-semibold text-gray-600">External handoffs:</span>
                        <select
                          aria-label="Run external protocol"
                          value=""
                          onChange={(e) => {
                            const found = externalProtocols.find((p) => p.id === e.target.value)
                            if (found) runExternalProtocol(found)
                          }}
                          className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700"
                        >
                          <option value="" disabled>
                            Launch Meta Ads / Google Ads / Custom…
                          </option>
                          {externalProtocols.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <p className="text-xs font-bold text-gray-700 mb-1.5 flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5 text-brand-navy" /> NY Advertising Checklist
                        </p>
                        <div className="flex flex-wrap gap-3 text-xs text-gray-700">
                          {[
                            { key: 'brokerageNameIncluded', label: 'Brokerage name' },
                            { key: 'fairHousingChecked', label: 'Fair Housing' },
                            { key: 'licensedTitleChecked', label: 'Licensed title' },
                            { key: 'optOutFooterChecked', label: 'Consent / opt-out' },
                          ].map((item) => (
                            <label key={item.key} className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={!!draft.compliance[item.key as keyof CampaignCompliance]}
                                onChange={(e) =>
                                  setDraft((p) => ({
                                    ...p,
                                    compliance: { ...p.compliance, [item.key]: e.target.checked },
                                  }))
                                }
                              />
                              {item.label}
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Final Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setWizardStep(3)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3.5 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back to Test
                  </button>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => saveCampaign(false)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-800 hover:bg-gray-50"
                    >
                      <Save className="h-3.5 w-3.5" /> Save Pack
                    </button>
                    {returnToRunId ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await saveCampaign(true)
                          navigate(`/marketing/runs/${returnToRunId}`)
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-navy-light"
                      >
                        Save &amp; Return to Run →
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={launchingRun}
                        onClick={handleLaunchRun}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-brand-navy px-4 py-2 text-xs font-bold text-white hover:bg-brand-navy-light"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {hasPendingAudience ? 'Launch Rapid-Send Run' : 'Save & Pick Contacts →'}
                      </button>
                    )}
                  </div>
                </div>
              </section>
            )}
          </div>

          {/* Right Sticky Live Multi-Channel Previewer */}
          <div className="xl:col-span-5 xl:sticky xl:top-6">
            <ChannelPreviewPane
              channel={previewChannel}
              onChannelChange={setPreviewChannel}
              text={renderedPreviewText}
              subject={renderedPreviewSubject}
              preheader={currentOverride.preheader || ''}
              linkUrl={effectiveLinkUrl}
              linkPreview={draft.linkPreview}
              mediaAssets={draft.mediaAssets}
              destination={currentOverride}
              compliance={draft.compliance}
              senderName={user?.name || 'Prime America Agent'}
              recipientName={activePreviewPerson.name}
              onRemediate={handleRemediate}
            />
          </div>
        </div>
      </div>
    </Layout>
  )
}
