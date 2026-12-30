import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Network, Search, UserPlus, Mail, Phone,
  Building2, User2, Trash2, Lock, Globe, Send, Check, X, FileText, Star, TrendingUp, MapPin,
  Printer, Eye, Users, Copy, LayoutGrid, List, Award, ExternalLink, ArrowRight
} from 'lucide-react'

import { EmptyState } from '@/components/common/EmptyState'
import { Layout } from '@/components/layout/Layout'
import { confirmAction, toast } from '@/lib/feedback'
import { NewConnectionModal } from '@/components/network/NewConnectionModal'
import { CompanyLogo } from '@/components/network/CompanyLogo'
import { Pagination } from '@/components/common/Pagination'
import clsx from 'clsx'
import { useAuth } from '@/context/AuthContext'
import { getClientFacingTitle } from '@/utils/reconciliation'
import { SkeletonList } from '@/components/common/SkeletonLoader'
import {
  companyLogoUrl,
  companySlug,
  extractBusinessDomain,
  safeExternalUrl,
} from '@/domain/network-companies'


interface UserTarget {
  id: string
  name: string
  role: string
  email: string
}

interface CrmContactOption {
  id: string
  first_name: string
  last_name: string
  email?: string | null
  phone?: string | null
  type?: string
}



const TYPE_CONFIG: Record<string, { label: string; color: string }> = {
  broker: { label: 'Broker', color: 'bg-blue-100 text-blue-700' },
  attorney: { label: 'Attorney', color: 'bg-indigo-100 text-indigo-700' },
  inspector: { label: 'Home Inspector', color: 'bg-purple-100 text-purple-700' },
  contractor: { label: 'Contractor', color: 'bg-amber-100 text-amber-700' },
  title: { label: 'Title Agent', color: 'bg-pink-100 text-pink-700' },
  mortgage: { label: 'Mortgage Broker', color: 'bg-sky-100 text-sky-700' },
  colleague: { label: 'Colleague', color: 'bg-gray-100 text-gray-700' },
}

const INTRODUCTION_STATUS_LABELS: Record<string, string> = {
  pending: 'Sent',
  accepted: 'In progress',
  completed: 'Completed',
  rejected: 'Declined',
}

export function NetworkPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [createdByFilter, setCreatedByFilter] = useState<'all' | 'me' | string>('me')
  const [referralCreatedByFilter, setReferralCreatedByFilter] = useState<'all' | 'me' | string>('me')
  const [users, setUsers] = useState<UserTarget[]>([])
  const [crmContacts, setCrmContacts] = useState<CrmContactOption[]>([])
  const [connections, setConnections] = useState<any[]>([])
  const [referrals, setReferrals] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [tab, setTab] = useState<'brokerage' | 'directory' | 'team' | 'referrals'>('directory')

  interface CustomTeamMember {

    id: string
    roleTitle: string
    connectionId: string
  }

  const [customTeamMembers, setCustomTeamMembers] = useState<CustomTeamMember[]>(() => {
    try {
      const saved = localStorage.getItem(`custom_team_members_v2_${user?.id || 'default'}`)
      if (saved) return JSON.parse(saved)
    } catch {
      // Fallback
    }
    return [
      { id: 'slot-1', roleTitle: 'Real Estate Attorney', connectionId: '' },
      { id: 'slot-2', roleTitle: 'Home Inspector', connectionId: '' },
      { id: 'slot-3', roleTitle: 'Mortgage Lender', connectionId: '' },
      { id: 'slot-4', roleTitle: 'Title & Settlement Agent', connectionId: '' },
      { id: 'slot-5', roleTitle: 'Home Contractor / Stager', connectionId: '' },
      { id: 'slot-6', roleTitle: 'Insurance / Partner', connectionId: '' },
    ]
  })
  const [isTeamPreviewOpen, setIsTeamPreviewOpen] = useState(false)
  const [copiedConnectionId, setCopiedConnectionId] = useState<string | null>(null)

  const saveTeamMembers = (members: CustomTeamMember[]) => {
    setCustomTeamMembers(members)
    localStorage.setItem(`custom_team_members_v2_${user?.id || 'default'}`, JSON.stringify(members))
  }

  const handleAddTeamMember = () => {
    const newMember: CustomTeamMember = {
      id: `slot-${Date.now()}`,
      roleTitle: 'Preferred Specialist',
      connectionId: ''
    }
    saveTeamMembers([...customTeamMembers, newMember])
  }

  const handleUpdateMember = (id: string, updates: Partial<CustomTeamMember>) => {
    const next = customTeamMembers.map((m) => (m.id === id ? { ...m, ...updates } : m))
    saveTeamMembers(next)
  }

  const handleRemoveMember = (id: string) => {
    const next = customTeamMembers.filter((m) => m.id !== id)
    saveTeamMembers(next)
  }

  const handlePrintTeamPackage = () => {
    const printWindow = window.open('', '_blank', 'width=900,height=1100')
    if (!printWindow) {
      toast.warning('Please allow popups for this site to export the PDF/Print presentation.')
      return
    }

    const itemsHtml = customTeamMembers
      .map((member) => {
        const conn = connections.find((c: any) => c.id === member.connectionId)
        if (!conn) {
          return `
            <div style="border: 1px dashed #cbd5e1; border-radius: 12px; padding: 16px; background: #f8fafc; text-align: center; page-break-inside: avoid;">
              <p style="font-weight: 800; color: #475569; margin: 0 0 4px 0; font-size: 13px;">${member.roleTitle}</p>
              <p style="color: #94a3b8; font-size: 11px; margin: 0;">Specialist pending selection</p>
            </div>
          `
        }
        return `
          <div style="border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px; background: #ffffff; page-break-inside: avoid; box-shadow: 0 1px 3px rgba(0,0,0,0.04); display: flex; flex-direction: column; justify-content: space-between;">
            <div>
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                <span style="background: rgba(1, 105, 111, 0.1); color: #01696F; font-size: 10px; font-weight: 800; text-transform: uppercase; padding: 3px 10px; border-radius: 999px;">
                  ${member.roleTitle}
                </span>
                ${conn.experience_rating ? `<span style="font-size: 10px; font-weight: bold; color: #b45309; background: #fffbeb; padding: 2px 6px; border-radius: 4px; border: 1px solid #fde68a;">★ ${conn.experience_rating}/5 Rated</span>` : ''}
              </div>
              <h4 style="font-size: 16px; font-weight: 900; color: #0f172a; margin: 0 0 2px 0;">${conn.name}</h4>
              ${conn.company ? `<p style="font-size: 12px; font-weight: 600; color: #334155; margin: 0 0 2px 0;">${conn.company}</p>` : ''}
              ${conn.title ? `<p style="font-size: 12px; color: #64748b; margin: 0;">${conn.title}</p>` : ''}
            </div>
            <div style="margin-top: 14px; padding-top: 10px; border-top: 1px solid #f1f5f9; font-size: 12px;">
              ${conn.phone ? `<p style="margin: 3px 0; color: #01696F; font-weight: bold;">📞 ${conn.phone}</p>` : ''}
              ${conn.email ? `<p style="margin: 3px 0; color: #2563eb; font-weight: 600;">✉️ ${conn.email}</p>` : ''}
              ${conn.address ? `<p style="margin: 3px 0; color: #64748b; font-size: 11px;">📍 ${conn.address}</p>` : ''}
            </div>
          </div>
        `
      })
      .join('')

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Recommended Specialist Team — Prime America Real Estate</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800;900&display=swap');
    * { box-sizing: border-box; }
    body { font-family: 'Inter', system-ui, -apple-system, sans-serif; margin: 0; padding: 36px; color: #0f172a; background: #ffffff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .header { border-bottom: 3px solid #01696F; padding-bottom: 20px; margin-bottom: 28px; display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; }
    .brand { font-size: 10px; font-weight: 900; letter-spacing: 2px; color: #01696F; text-transform: uppercase; background: #f0fdf4; padding: 4px 10px; border-radius: 6px; display: inline-block; margin-bottom: 8px; border: 1px solid #bbf7d0; }
    .title { font-size: 24px; font-weight: 900; color: #01696F; margin: 0; letter-spacing: -0.5px; }
    .subtitle { font-size: 12px; color: #64748b; margin-top: 4px; font-weight: 500; }
    .agent-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px 18px; text-align: right; min-width: 220px; }
    .agent-name { font-weight: 800; color: #01696F; font-size: 14px; margin: 0; }
    .agent-title { font-size: 11px; color: #64748b; margin: 2px 0 0 0; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 18px; margin-bottom: 28px; }
    .footer { border-top: 1px solid #e2e8f0; padding-top: 16px; display: flex; justify-content: space-between; font-size: 11px; color: #94a3b8; font-weight: 500; }
    @media print {
      body { padding: 20px; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <span class="brand">PRIME AMERICA REAL ESTATE</span>
      <h1 class="title">Your Recommended Real Estate Specialist Team</h1>
      <p class="subtitle">Official Client Referral Package curated by ${user?.name || 'Your Agent'} for your property transaction.</p>
    </div>
    <div class="agent-card">
      <p class="agent-name">${user?.name || 'Prime America Agent'}</p>
      <p class="agent-title">${getClientFacingTitle(user)}</p>
      ${user?.email ? `<p class="agent-title">${user.email}</p>` : ''}
    </div>
  </div>

  <div class="grid">
    ${itemsHtml}
  </div>

  <div class="footer">
    <span>© ${new Date().getFullYear()} Prime America Real Estate — Verified Vendor Network</span>
    <span>Prepared exclusively for client reference</span>
  </div>

  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 300);
    };
  </script>
</body>
</html>`

    printWindow.document.open()
    printWindow.document.write(html)
    printWindow.document.close()
  }



  const [isReferralModalOpen, setIsReferralModalOpen] = useState(false)
  const [selectedConnection, setSelectedConnection] = useState<any | null>(null)
  const [enlargedImage, setEnlargedImage] = useState<string | null>(null)
  const [browseMode, setBrowseMode] = useState<'people' | 'companies'>('people')
  const [layoutMode, setLayoutMode] = useState<'grid' | 'list'>('grid')
  const [sortBy, setSortBy] = useState<'recommended' | 'active' | 'name' | 'newest'>('recommended')
  const [companies, setCompanies] = useState<any[]>([])
  const [directoryPage, setDirectoryPage] = useState(1)
  const [referralPage, setReferralPage] = useState(1)
  const DIRECTORY_PAGE_SIZE = layoutMode === 'list' ? 24 : 18
  const REFERRAL_PAGE_SIZE = 10
  const [typeConfig, setTypeConfig] = useState<Record<string, { label: string; color: string }>>(TYPE_CONFIG)

  const fetchConnections = async () => {
    try {
      const params = new URLSearchParams()
      if (['admin', 'broker'].includes(user?.role || '')) params.set('owner', 'all')
      const res = await fetch(`/api/network${params.size ? `?${params}` : ''}`)
      const json = await res.json()
      if (json && json.success && Array.isArray(json.data)) setConnections(json.data)
    } catch (e) {
      console.error(e)
    } finally {
      setIsLoading(false)
    }
  }

  const fetchCompanies = async (scope: 'brokerage' | 'my' | 'all' = tab === 'brokerage' ? 'brokerage' : 'my') => {
    try {
      const res = await fetch(`/api/network/companies?scope=${scope}`)
      const json = await res.json()
      if (json && json.success && Array.isArray(json.data)) setCompanies(json.data)
    } catch (e) {
      console.error('Failed to load network companies', e)
    }
  }

  const fetchReferrals = async (sender = referralCreatedByFilter) => {
    try {
      const params = new URLSearchParams()
      if (['admin', 'broker'].includes(user?.role || '')) params.set('sender', sender)
      const res = await fetch(`/api/network/referrals${params.size ? `?${params}` : ''}`)
      const json = await res.json()
      if (json && json.success && Array.isArray(json.data)) setReferrals(json.data)
    } catch (e) {
      console.error(e)
    }
  }

  useEffect(() => {
    fetchConnections()
    fetchReferrals()
    fetch('/api/contacts?limit=100&lifecycle_stage=all&is_archived=0')
      .then((res) => res.json())
      .then((json) => setCrmContacts(Array.isArray(json?.data?.contacts) ? json.data.contacts : []))
      .catch((error) => console.error('Failed to load CRM contacts for introductions', error))
    async function loadModuleSettings() {
      try {
        const res = await fetch('/api/workspace-settings?key=module_settings')
        const json = await res.json()
        if (json.success && json.data?.value) {
          const settings = typeof json.data.value === 'string' ? JSON.parse(json.data.value) : json.data.value
          const customTypes = settings.network_connection_types || []
          if (customTypes.length > 0) {
            const next: Record<string, { label: string; color: string }> = {}
            const colors = [
              'bg-blue-100 text-blue-700',
              'bg-indigo-100 text-indigo-700',
              'bg-purple-100 text-purple-700',
              'bg-amber-100 text-amber-700',
              'bg-pink-100 text-pink-700',
              'bg-sky-100 text-sky-700',
              'bg-gray-100 text-gray-700',
              'bg-emerald-100 text-emerald-700',
              'bg-teal-100 text-teal-700',
            ]
            customTypes.forEach((t: string, i: number) => {
              const label = t.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
              const color = colors[i % colors.length]
              next[t] = { label, color }
            })
            setTypeConfig(next)
          }
        }
      } catch (e) {
        console.error(e)
      }
    }
    loadModuleSettings()
  }, [])

  useEffect(() => {
    async function loadUsers() {
      if (!['admin', 'broker'].includes(user?.role || '')) {
        setUsers([])
        return
      }
      try {
        const res = await fetch('/api/contacts/tools/users')
        const json = await res.json()
        if (json.success && Array.isArray(json.data)) {
          setUsers(json.data)
        }
      } catch (e) {
        console.error(e)
      }
    }
    loadUsers()
  }, [user])

  const handleDelete = async (id: string) => {
    if (!(await confirmAction('Are you sure you want to delete this connection?'))) return
    try {
      await fetch(`/api/network/${id}`, { method: 'DELETE' })
      toast.success('Connection deleted.')
      fetchConnections()
    } catch (e) {
      console.error(e)
      toast.error('Failed to delete connection.')
    }
  }

  const handleNetworkAction = async (id: string, action: 'save' | 'share') => {
    try {
      const response = await fetch(`/api/network/${id}/${action}`, { method: 'POST' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not update network')
      await fetchConnections()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update network')
    }
  }

  const handleCopyConnection = async (connection: any) => {
    const text = [
      connection.name,
      connection.title,
      connection.company,
      connection.email && `Email: ${connection.email}`,
      (connection.phone || connection.telephone) && `Phone: ${connection.phone || connection.telephone}`,
      connection.website && `Website: ${connection.website}`,
      connection.address && `Address: ${connection.address}`,
    ].filter(Boolean).join('\n')

    try {
      await navigator.clipboard.writeText(text)
      setCopiedConnectionId(connection.id)
      window.setTimeout(() => setCopiedConnectionId(null), 1800)
    } catch {
      window.prompt('Copy connection details:', text)
    }
  }


  const [handshakeNotice, setHandshakeNotice] = useState<{
    clientName: string
    vendorName: string
    vendorEmail?: string
    vendorPhone?: string
    mailtoUrl: string
    smsUrl: string
  } | null>(null)

  useEffect(() => {
    if (tab === 'brokerage' || tab === 'directory') {
      void fetchCompanies(tab === 'brokerage' ? 'brokerage' : 'my')
    }
  }, [tab, connections.length])

  const scopeConnections = useMemo(() => {
    return connections.filter((c) => {
      if (tab === 'brokerage') return !c.is_private
      const targetUserId = createdByFilter === 'me' ? user?.id : createdByFilter
      return c.created_by === targetUserId || (targetUserId === user?.id && !!c.in_my_network)
    })
  }, [connections, createdByFilter, user, tab])

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const c of scopeConnections) {
      if (c.type) counts[c.type] = (counts[c.type] || 0) + 1
    }
    return counts
  }, [scopeConnections])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matched = scopeConnections.filter((c) => {
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !(c.title || '').toLowerCase().includes(q) &&
        !(c.company || '').toLowerCase().includes(q) &&
        !(c.address || '').toLowerCase().includes(q) &&
        !(c.email || '').toLowerCase().includes(q)
      ) {
        return false
      }
      if (typeFilter && c.type !== typeFilter) return false
      return true
    })

    return [...matched].sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return String(a.name || '').localeCompare(String(b.name || ''))
        case 'active':
          return (Number(b.total_referrals || 0) - Number(a.total_referrals || 0)) || String(a.name || '').localeCompare(String(b.name || ''))
        case 'newest':
          return String(b.connected_at || '').localeCompare(String(a.connected_at || ''))
        case 'recommended':
        default: {
          const ratingDiff = Number(b.experience_rating || 0) - Number(a.experience_rating || 0)
          if (ratingDiff !== 0) return ratingDiff
          const refDiff = Number(b.successful_referrals || 0) - Number(a.successful_referrals || 0)
          if (refDiff !== 0) return refDiff
          return String(a.name || '').localeCompare(String(b.name || ''))
        }
      }
    })
  }, [scopeConnections, query, typeFilter, sortBy])

  const filteredCompanies = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matched = companies.filter((co) => {
      if (
        q &&
        !String(co.name || '').toLowerCase().includes(q) &&
        !String(co.domain || '').toLowerCase().includes(q) &&
        !String(co.industry || '').toLowerCase().includes(q) &&
        !String(co.address || '').toLowerCase().includes(q) &&
        !String(co.description || '').toLowerCase().includes(q)
      ) {
        return false
      }
      if (typeFilter && !Array.isArray(co.types)) return false
      if (typeFilter && !co.types.includes(typeFilter)) return false
      return true
    })

    return [...matched].sort((a, b) => {
      if (a.is_preferred !== b.is_preferred) return a.is_preferred ? -1 : 1
      switch (sortBy) {
        case 'name':
          return String(a.name || '').localeCompare(String(b.name || ''))
        case 'active':
          return Number(b.total_referrals || 0) - Number(a.total_referrals || 0)
        case 'recommended':
        default:
          return (
            Number(b.people_count || 0) - Number(a.people_count || 0) ||
            Number(b.avg_rating || 0) - Number(a.avg_rating || 0) ||
            String(a.name || '').localeCompare(String(b.name || ''))
          )
      }
    })
  }, [companies, query, typeFilter, sortBy])

  useEffect(() => {
    setDirectoryPage(1)
  }, [query, typeFilter, createdByFilter, tab, browseMode, layoutMode, sortBy])




  useEffect(() => {
    if (tab === 'referrals') setReferralPage(1)
  }, [tab])

  const activeItemsTotal = browseMode === 'companies' ? filteredCompanies.length : filtered.length
  const directoryTotalPages = Math.max(1, Math.ceil(activeItemsTotal / DIRECTORY_PAGE_SIZE))
  const pagedConnections = useMemo(() => {
    const start = (directoryPage - 1) * DIRECTORY_PAGE_SIZE
    return filtered.slice(start, start + DIRECTORY_PAGE_SIZE)
  }, [filtered, directoryPage, DIRECTORY_PAGE_SIZE])

  const pagedCompanies = useMemo(() => {
    const start = (directoryPage - 1) * DIRECTORY_PAGE_SIZE
    return filteredCompanies.slice(start, start + DIRECTORY_PAGE_SIZE)
  }, [filteredCompanies, directoryPage, DIRECTORY_PAGE_SIZE])

  const referralTotalPages = Math.max(1, Math.ceil(referrals.length / REFERRAL_PAGE_SIZE))
  const pagedReferrals = useMemo(() => {
    const start = (referralPage - 1) * REFERRAL_PAGE_SIZE
    return referrals.slice(start, start + REFERRAL_PAGE_SIZE)
  }, [referrals, referralPage])

  const analytics = useMemo(() => {
    const totalConnections = filtered.length
    const totalReferrals = referrals.length
    const completedReferrals = referrals.filter((r: any) => r.status === 'completed').length
    const conversionRate = totalReferrals > 0 ? Math.round((completedReferrals / totalReferrals) * 100) : 0

    const ratings = filtered
      .map((c: any) => Number(c.experience_rating || 0))
      .filter((n: number) => n > 0)
    const avgRating = ratings.length > 0
      ? Math.round((ratings.reduce((a: number, b: number) => a + b, 0) / ratings.length) * 10) / 10
      : 0

    const typeCounts: Record<string, number> = {}
    filtered.forEach((c: any) => {
      typeCounts[c.type] = (typeCounts[c.type] || 0) + 1
    })
    const topType = Object.entries(typeCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'n/a'

    return {
      totalConnections,
      totalReferrals,
      completedReferrals,
      conversionRate,
      avgRating,
      topType,
    }
  }, [filtered, referrals])

  if (isLoading) {
    return (
      <Layout title="Network">
        <div className="p-6 space-y-3">
          <SkeletonList rows={7} />
        </div>
      </Layout>
    )
  }

  const handleUpdateReferralStatus = async (id: string, newStatus: string) => {
    try {
      let experience_rating: number | undefined
      let experience_notes: string | undefined

      if (newStatus === 'completed') {
        const ratingInput = prompt('Rate client/customer experience for this referral (1-5):', '5')
        const parsed = Number(ratingInput || '')
        if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 5) {
          experience_rating = parsed
        }
        const notesInput = prompt('Optional experience notes for future business decisions:')
        if (notesInput && notesInput.trim()) {
          experience_notes = notesInput.trim()
        }
      }

      await fetch(`/api/network/referrals/${id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus, experience_rating, experience_notes })
      })
      fetchReferrals()
      fetchConnections()
    } catch (e) {
      console.error(e)
    }
  }


  const handleSendReferral = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!selectedConnection) return
    const formData = new FormData(e.currentTarget)
    const data = Object.fromEntries(formData.entries())
    const crmContact = crmContacts.find((contact) => contact.id === String(data.crm_contact_id || ''))
    if (!crmContact) return
    const clientName = `${crmContact.first_name} ${crmContact.last_name}`.trim()

    try {
      const res = await fetch('/api/network/referrals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient_connection_id: selectedConnection.id,
          crm_contact_id: crmContact.id,
          referral_type: data.referral_type,
          notes: data.notes
        })
      })
      if (res.ok) {
        setIsReferralModalOpen(false)

        // Prepare optional introduction messages after the tracked event is saved.
        const vendorName = selectedConnection.name
        const subject = encodeURIComponent(`Prime America Client Introduction: ${clientName}`)
        const body = encodeURIComponent(
          `Hello ${vendorName},\n\nI am introducing ${clientName} (${crmContact.phone || crmContact.email || 'contact details available in CRM'}). They are looking for your services.\n\nNotes: ${data.notes || 'None'}\n\nBest regards,\n${user?.name || 'Prime America Agent'}`
        )
        const mailtoUrl = selectedConnection.email ? `mailto:${selectedConnection.email}?subject=${subject}&body=${body}` : '#'
        const smsUrl = selectedConnection.phone ? `sms:${selectedConnection.phone}?body=${encodeURIComponent(`Hi ${vendorName}, referring ${clientName} to you! Details: ${data.notes || ''}`)}` : '#'

        setHandshakeNotice({
          clientName,
          vendorName,
          vendorEmail: selectedConnection.email,
          vendorPhone: selectedConnection.phone,
          mailtoUrl,
          smsUrl,
        })

        setSelectedConnection(null)
        fetchReferrals()
      }
    } catch (e) {
      console.error(e)
    }
  }


  return (
    <Layout title="Network">
      {/* Header */}
      <div className="mb-6 flex flex-wrap gap-4 items-center justify-between border-b border-ws-border pb-5">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-ws-md bg-ws-primary-soft border border-ws-border flex items-center justify-center">
            <Network className="h-5 w-5 text-ws-primary" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-ws-ink-strong">Professional Network</h2>
            <p className="text-sm text-ws-ink-muted">Trusted partners, company portals, preferred teams, and client introductions</p>
          </div>
        </div>

        {/* Sub-Tabs — My Network default, Brokerage Network alongside */}
        <div className="flex flex-wrap gap-1 p-1 bg-ws-muted rounded-ws-md border border-ws-border">
          <button
            type="button"
            onClick={() => setTab('directory')}
            className={clsx(
              'px-3.5 py-2 rounded-ws-sm text-xs sm:text-sm font-semibold transition-colors cursor-pointer',
              tab === 'directory' ? 'bg-ws-surface text-ws-ink-strong shadow-xs' : 'text-ws-ink-muted hover:text-ws-ink'
            )}
          >
            My Network
          </button>
          <button
            type="button"
            onClick={() => setTab('brokerage')}
            className={clsx(
              'px-3.5 py-2 rounded-ws-sm text-xs sm:text-sm font-semibold transition-colors cursor-pointer',
              tab === 'brokerage' ? 'bg-ws-surface text-ws-ink-strong shadow-xs' : 'text-ws-ink-muted hover:text-ws-ink'
            )}
          >
            Brokerage Network
          </button>
          <button
            type="button"
            onClick={() => setTab('team')}
            className={clsx(
              'px-3.5 py-2 rounded-ws-sm text-xs sm:text-sm font-semibold transition-colors flex items-center gap-1.5 cursor-pointer',
              tab === 'team' ? 'bg-ws-primary text-ws-primary-foreground shadow-xs' : 'text-ws-ink-muted hover:text-ws-ink'
            )}
          >
            <Users className="h-3.5 w-3.5" />
            Team Builder
          </button>
          <button
            type="button"
            onClick={() => setTab('referrals')}
            className={clsx(
              'px-3.5 py-2 rounded-ws-sm text-xs sm:text-sm font-semibold transition-colors cursor-pointer',
              tab === 'referrals' ? 'bg-ws-surface text-ws-ink-strong shadow-xs' : 'text-ws-ink-muted hover:text-ws-ink'
            )}
          >
            Referral Tracker
          </button>
        </div>
      </div>

      {(tab === 'directory' || tab === 'brokerage') && (
        <div className="space-y-4">
          {/* Scope Heading + Inline Summary Metrics */}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-ws-ink-strong">
                {tab === 'brokerage' ? 'Brokerage Network' : 'My Network'}
              </h3>
              <p className="text-xs sm:text-sm text-ws-ink-muted">
                {tab === 'brokerage'
                  ? 'Explore vetted brokerage partners and companies. Click any person or company to open their portal.'
                  : 'Your saved specialists and private contacts. Click any profile to call, email, or introduce a client.'}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-ws-ink-muted">
              <span className="font-semibold text-ws-ink-secondary tabular-nums">
                {scopeConnections.length} {scopeConnections.length === 1 ? 'person' : 'people'}
              </span>
              <span>•</span>
              <span className="font-semibold text-ws-ink-secondary tabular-nums">
                {companies.length} {companies.length === 1 ? 'company' : 'companies'}
              </span>
              {analytics.avgRating > 0 && (
                <>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                    <Star className="h-3 w-3 fill-amber-400 text-amber-500" /> {analytics.avgRating} avg
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Search-First Command Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex-1 min-w-[220px] flex items-center gap-2 bg-ws-surface border border-ws-border-input rounded-ws-md px-3.5 py-2 shadow-2xs focus-within:ring-2 focus-within:ring-ws-ring">
              <Search className="h-4 w-4 text-ws-ink-muted flex-shrink-0" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  browseMode === 'companies'
                    ? 'Search companies, domains, industries, or locations…'
                    : 'Search people, companies, specialties, or cities…'
                }
                className="flex-1 bg-transparent text-sm text-ws-ink placeholder:text-ws-ink-muted focus:outline-none min-w-0"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="text-ws-ink-muted hover:text-ws-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* People | Companies Switcher */}
            <div className="inline-flex items-center rounded-ws-md border border-ws-border bg-ws-muted p-1">
              <button
                type="button"
                onClick={() => setBrowseMode('people')}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-ws-sm px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  browseMode === 'people' ? 'bg-ws-surface text-ws-ink-strong shadow-xs' : 'text-ws-ink-muted hover:text-ws-ink'
                )}
              >
                <User2 className="h-3.5 w-3.5" />
                People
                <span className="text-[10px] text-ws-ink-muted tabular-nums">({filtered.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setBrowseMode('companies')}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-ws-sm px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  browseMode === 'companies' ? 'bg-ws-surface text-ws-ink-strong shadow-xs' : 'text-ws-ink-muted hover:text-ws-ink'
                )}
              >
                <Building2 className="h-3.5 w-3.5" />
                Companies
                <span className="text-[10px] text-ws-ink-muted tabular-nums">({filteredCompanies.length})</span>
              </button>
            </div>

            {/* Sort */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              aria-label="Sort directory"
              className="rounded-ws-md border border-ws-border-input bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary focus:outline-none focus:ring-2 focus:ring-ws-ring cursor-pointer"
            >
              <option value="recommended">Top Rated</option>
              <option value="active">Most Introductions</option>
              <option value="name">Name (A–Z)</option>
              {browseMode === 'people' && <option value="newest">Recently Added</option>}
            </select>

            {tab === 'directory' && browseMode === 'people' && ['admin', 'broker'].includes(user?.role || '') && (
              <select
                value={createdByFilter}
                onChange={(e) => setCreatedByFilter(e.target.value)}
                aria-label="Filter by network owner"
                className="rounded-ws-md border border-ws-border-input bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary focus:outline-none focus:ring-2 focus:ring-ws-ring cursor-pointer"
              >
                <option value="me">My network</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            )}

            {/* Grid | List Layout Toggle */}
            <div className="inline-flex items-center rounded-ws-md border border-ws-border bg-ws-muted p-1">
              <button
                type="button"
                onClick={() => setLayoutMode('grid')}
                aria-label="Card grid view"
                title="Card grid view"
                className={clsx(
                  'rounded-ws-sm p-1.5 transition-colors cursor-pointer',
                  layoutMode === 'grid' ? 'bg-ws-surface text-ws-ink-strong shadow-xs' : 'text-ws-ink-muted hover:text-ws-ink'
                )}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('list')}
                aria-label="Compact list view"
                title="Compact list view"
                className={clsx(
                  'rounded-ws-sm p-1.5 transition-colors cursor-pointer',
                  layoutMode === 'list' ? 'bg-ws-surface text-ws-ink-strong shadow-xs' : 'text-ws-ink-muted hover:text-ws-ink'
                )}
              >
                <List className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-ws-md bg-ws-primary px-4 py-2 text-xs sm:text-sm font-semibold text-ws-primary-foreground hover:bg-ws-primary-hover shadow-xs transition-colors cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              Add Connection
            </button>
          </div>

          {/* Interactive Category Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
            <button
              type="button"
              onClick={() => setTypeFilter('')}
              className={clsx(
                'flex-shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                typeFilter === ''
                  ? 'border-ws-primary bg-ws-primary text-ws-primary-foreground'
                  : 'border-ws-border bg-ws-surface text-ws-ink-secondary hover:bg-ws-hover'
              )}
            >
              <span>All</span>
              <span className={clsx('text-[10px] tabular-nums', typeFilter === '' ? 'opacity-80' : 'text-ws-ink-muted')}>
                {scopeConnections.length}
              </span>
            </button>
            {Object.entries(typeConfig).map(([key, cfg]) => {
              const count = categoryCounts[key] || 0
              const active = typeFilter === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTypeFilter(active ? '' : key)}
                  className={clsx(
                    'flex-shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                    active
                      ? 'border-ws-primary bg-ws-primary text-ws-primary-foreground'
                      : 'border-ws-border bg-ws-surface text-ws-ink-secondary hover:bg-ws-hover'
                  )}
                >
                  <span>{cfg.label}</span>
                  <span className={clsx('text-[10px] tabular-nums', active ? 'opacity-80' : 'text-ws-ink-muted')}>
                    {count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Directory Results: People OR Companies */}
          {browseMode === 'companies' ? (
            filteredCompanies.length === 0 ? (
              <div className="rounded-ws-lg border border-ws-border bg-ws-surface py-16 px-6 text-center shadow-2xs">
                <Building2 className="h-12 w-12 mx-auto mb-3 text-ws-ink-muted opacity-40" />
                <h3 className="text-base font-bold text-ws-ink-strong">No companies match your filters</h3>
                <p className="text-sm text-ws-ink-muted mt-1 max-w-md mx-auto">
                  Companies appear automatically whenever connections list a firm name.
                </p>
              </div>
            ) : layoutMode === 'list' ? (
              <div className="rounded-ws-lg border border-ws-border bg-ws-surface overflow-hidden shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm min-w-[680px]">
                    <thead className="bg-ws-subtle border-b border-ws-border text-xs text-ws-ink-subtle">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Company</th>
                        <th className="px-4 py-3 font-semibold">Specialty</th>
                        <th className="px-4 py-3 font-semibold">Contacts</th>
                        <th className="px-4 py-3 font-semibold">Rating</th>
                        <th className="px-4 py-3 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ws-border-subtle">
                      {pagedCompanies.map((co) => {
                        const web = safeExternalUrl(co.website)
                        return (
                          <tr
                            key={co.slug}
                            onClick={() => navigate(`/network/companies/${encodeURIComponent(co.slug)}`)}
                            className="hover:bg-ws-subtle cursor-pointer transition-colors"
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <CompanyLogo name={co.name} logoUrl={co.logo_url} size="sm" />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-ws-ink-strong truncate">{co.name}</span>
                                    {co.is_preferred && (
                                      <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                        <Award className="h-2.5 w-2.5" /> Preferred
                                      </span>
                                    )}
                                  </div>
                                  {co.domain && <p className="text-xs text-ws-ink-muted truncate">{co.domain}</p>}
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-xs text-ws-ink-secondary capitalize">
                              {(co.industry || co.types?.[0] || 'Partner').replace(/_/g, ' ')}
                            </td>
                            <td className="px-4 py-3 text-xs font-semibold text-ws-ink-secondary tabular-nums">
                              {co.people_count} {co.people_count === 1 ? 'contact' : 'contacts'}
                            </td>
                            <td className="px-4 py-3 text-xs font-semibold text-amber-700 tabular-nums">
                              {co.avg_rating > 0 ? `★ ${co.avg_rating}` : '—'}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                                {web && (
                                  <a
                                    href={web}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="rounded-ws-xs border border-ws-border px-2.5 py-1 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover"
                                  >
                                    Website
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => navigate(`/network/companies/${encodeURIComponent(co.slug)}`)}
                                  className="inline-flex items-center gap-1 rounded-ws-xs px-2.5 py-1 text-xs font-semibold text-ws-link hover:bg-ws-hover cursor-pointer"
                                >
                                  Open <ArrowRight className="h-3 w-3" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {pagedCompanies.map((co) => {
                  const web = safeExternalUrl(co.website)
                  return (
                    <div
                      key={co.slug}
                      onClick={() => navigate(`/network/companies/${encodeURIComponent(co.slug)}`)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          navigate(`/network/companies/${encodeURIComponent(co.slug)}`)
                        }
                      }}
                      className="group rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs hover:border-ws-primary/50 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-start gap-3">
                          <CompanyLogo name={co.name} logoUrl={co.logo_url} size="md" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h4 className="font-bold text-ws-ink-strong group-hover:text-ws-link truncate">
                                {co.name}
                              </h4>
                              {co.is_preferred && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                  <Award className="h-2.5 w-2.5" /> Preferred
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-ws-ink-muted truncate mt-0.5 capitalize">
                              {(co.industry || co.types?.[0] || 'Partner').replace(/_/g, ' ')}
                              {co.domain ? ` · ${co.domain}` : ''}
                            </p>
                          </div>
                        </div>

                        {co.description && (
                          <p className="mt-3 text-xs text-ws-ink-secondary line-clamp-2 leading-relaxed">
                            {co.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-ws-border-subtle pt-3 text-xs">
                        <div className="flex items-center gap-3 text-ws-ink-muted">
                          <span className="font-semibold text-ws-ink-secondary tabular-nums">
                            {co.people_count} {co.people_count === 1 ? 'contact' : 'contacts'}
                          </span>
                          {co.avg_rating > 0 && (
                            <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700">
                              <Star className="h-3 w-3 fill-amber-400 text-amber-500" /> {co.avg_rating}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          {web && (
                            <a
                              href={web}
                              target="_blank"
                              rel="noreferrer"
                              title="Visit website"
                              className="p-1.5 rounded-ws-xs text-ws-ink-muted hover:bg-ws-hover hover:text-ws-link"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                          <span className="font-semibold text-ws-link group-hover:underline">
                            View →
                          </span>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          ) : filtered.length === 0 ? (
            query.trim() || typeFilter !== 'all' ? (
              <EmptyState
                icon={Search}
                tone="filtered"
                title="No partners match your search"
                description="Clear your search or category filter to see more professionals."
                ctaLabel="Clear filters"
                onCTA={() => {
                  setQuery('')
                  setTypeFilter('all')
                }}
                secondaryCtaLabel="Add Connection"
                onSecondaryCTA={() => setIsModalOpen(true)}
              />
            ) : (
              <EmptyState
                icon={Network}
                title={
                  tab === 'directory'
                    ? 'Build your personal partner network'
                    : 'No brokerage partners added yet'
                }
                description="Keep trusted attorneys, lenders, title agents, and inspectors ready for instant client introductions."
                highlights={[
                  'One-click client referral cards',
                  'Shared company portals & ratings',
                  'Private or brokerage-wide access',
                ]}
                ctaLabel="Add your first partner"
                onCTA={() => setIsModalOpen(true)}
                secondaryCtaLabel={
                  tab === 'directory' ? 'Browse Brokerage Network' : undefined
                }
                onSecondaryCTA={
                  tab === 'directory' ? () => setTab('brokerage') : undefined
                }
              />
            )
          ) : layoutMode === 'list' ? (
            <div className="rounded-ws-lg border border-ws-border bg-ws-surface overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm min-w-[740px]">
                  <thead className="bg-ws-subtle border-b border-ws-border text-xs text-ws-ink-subtle">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Professional</th>
                      <th className="px-4 py-3 font-semibold">Company</th>
                      <th className="px-4 py-3 font-semibold">Category</th>
                      <th className="px-4 py-3 font-semibold">Rating</th>
                      <th className="px-4 py-3 font-semibold text-right">Quick Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ws-border-subtle">
                    {pagedConnections.map((conn) => {
                      const cfg = typeConfig[conn.type] || {
                        label: conn.type.split('_').map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
                        color: 'bg-ws-muted text-ws-ink-subtle',
                      }
                      const slug = companySlug(conn.company)
                      const dial = conn.phone || conn.telephone
                      return (
                        <tr
                          key={conn.id}
                          onClick={() => navigate(`/network/${conn.id}`)}
                          className="hover:bg-ws-subtle cursor-pointer transition-colors group"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="h-9 w-9 rounded-full bg-ws-primary-soft border border-ws-border flex items-center justify-center overflow-hidden flex-shrink-0">
                                {conn.picture_url ? (
                                  <img src={conn.picture_url} alt={conn.name} className="h-full w-full object-cover" />
                                ) : (
                                  <User2 className="h-4 w-4 text-ws-primary" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-bold text-ws-ink-strong group-hover:text-ws-link truncate">
                                    {conn.name}
                                  </span>
                                  {conn.is_private ? (
                                    <Lock className="h-3 w-3 text-ws-ink-muted flex-shrink-0" />
                                  ) : (
                                    <Globe className="h-3 w-3 text-ws-ink-muted/60 flex-shrink-0" />
                                  )}
                                </div>
                                {conn.title && <p className="text-xs text-ws-ink-muted truncate">{conn.title}</p>}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {conn.company && slug ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  navigate(`/network/companies/${encodeURIComponent(slug)}`)
                                }}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-ws-link hover:underline cursor-pointer"
                              >
                                <Building2 className="h-3.5 w-3.5 text-ws-ink-muted" />
                                <span className="truncate max-w-[180px]">{conn.company}</span>
                              </button>
                            ) : (
                              <span className="text-xs text-ws-ink-muted">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex text-[11px] font-semibold rounded-full px-2.5 py-0.5 ${cfg.color}`}>
                              {cfg.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold text-amber-700 tabular-nums">
                            {Number(conn.experience_rating || 0) > 0 ? `★ ${conn.experience_rating}` : '—'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                              {dial && (
                                <a
                                  href={`tel:${dial}`}
                                  title={`Call ${dial}`}
                                  className="p-1.5 rounded-ws-xs border border-ws-border text-ws-ink-secondary hover:bg-ws-hover"
                                >
                                  <Phone className="h-3.5 w-3.5" />
                                </a>
                              )}
                              {conn.email && (
                                <a
                                  href={`mailto:${conn.email}`}
                                  title={`Email ${conn.email}`}
                                  className="p-1.5 rounded-ws-xs border border-ws-border text-ws-ink-secondary hover:bg-ws-hover"
                                >
                                  <Mail className="h-3.5 w-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedConnection(conn)
                                  setIsReferralModalOpen(true)
                                }}
                                className="rounded-ws-xs border border-ws-border px-2.5 py-1 text-xs font-semibold text-ws-link hover:bg-ws-hover cursor-pointer"
                              >
                                Introduce
                              </button>
                              {tab === 'brokerage' && conn.created_by !== user?.id && (
                                <button
                                  type="button"
                                  disabled={!!conn.in_my_network}
                                  onClick={() => void handleNetworkAction(conn.id, 'save')}
                                  className="rounded-ws-xs bg-ws-success-soft px-2.5 py-1 text-xs font-semibold text-ws-success disabled:opacity-50 cursor-pointer"
                                >
                                  {conn.in_my_network ? 'Saved' : 'Save'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {pagedConnections.map((conn) => {
                const cfg = typeConfig[conn.type] || {
                  label: conn.type.split('_').map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
                  color: 'bg-ws-muted text-ws-ink-subtle',
                }
                const slug = companySlug(conn.company)
                const domain = extractBusinessDomain(conn.website, conn.email)
                const logoUrl = companyLogoUrl(domain, null)
                const dial = conn.phone || conn.telephone
                const webHref = safeExternalUrl(conn.website)

                return (
                  <div
                    key={conn.id}
                    onClick={() => navigate(`/network/${conn.id}`)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        navigate(`/network/${conn.id}`)
                      }
                    }}
                    className="group bg-ws-surface rounded-ws-lg border border-ws-border p-5 shadow-2xs hover:border-ws-primary/50 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-4"
                  >
                    <div>
                      {/* Card Top: Avatar + Name/Title + Category */}
                      <div className="flex items-start gap-3.5">
                        <div className="h-12 w-12 rounded-full bg-ws-primary-soft border border-ws-border flex items-center justify-center flex-shrink-0 overflow-hidden">
                          {conn.picture_url ? (
                            <img src={conn.picture_url} alt={conn.name} className="h-full w-full object-cover" />
                          ) : (
                            <User2 className="h-6 w-6 text-ws-primary" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="font-bold text-ws-ink-strong group-hover:text-ws-link truncate text-sm">
                              {conn.name}
                            </p>
                            {conn.is_private ? (
                              <span title="Private to creator"><Lock className="h-3 w-3 text-ws-ink-muted flex-shrink-0" /></span>
                            ) : (
                              <span title="Shared with Brokerage"><Globe className="h-3 w-3 text-ws-ink-muted/60 flex-shrink-0" /></span>
                            )}
                          </div>
                          <p className="text-xs text-ws-ink-muted truncate mt-0.5">
                            {conn.title || cfg.label}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className={`inline-flex text-[10px] font-semibold rounded-full px-2 py-0.5 ${cfg.color}`}>
                              {cfg.label}
                            </span>
                            {Number(conn.experience_rating || 0) > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-700">
                                <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                                {conn.experience_rating}
                              </span>
                            )}
                            {Number(conn.total_referrals || 0) > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] text-ws-success font-medium">
                                <TrendingUp className="h-3 w-3" />
                                {conn.successful_referrals || 0}/{conn.total_referrals}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Clickable Company Link */}
                      {conn.company && slug && (
                        <div className="mt-3.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              navigate(`/network/companies/${encodeURIComponent(slug)}`)
                            }}
                            className="inline-flex items-center gap-2 rounded-ws-sm border border-ws-border bg-ws-subtle px-2.5 py-1.5 text-xs font-semibold text-ws-ink-secondary hover:border-ws-primary/40 hover:text-ws-link transition-colors max-w-full cursor-pointer"
                          >
                            <CompanyLogo name={conn.company} logoUrl={logoUrl} size="xs" />
                            <span className="truncate">{conn.company}</span>
                          </button>
                        </div>
                      )}

                      {/* Compact Location / Website Meta */}
                      {(conn.address || webHref) && (
                        <div className="mt-3 space-y-1 text-xs text-ws-ink-muted">
                          {conn.address && (
                            <p className="flex items-center gap-1.5 truncate">
                              <MapPin className="h-3 w-3 flex-shrink-0" />
                              <span className="truncate">{conn.address}</span>
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Quick Action Footer */}
                    <div
                      className="pt-3 border-t border-ws-border-subtle flex items-center justify-between gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1.5">
                        {dial && (
                          <a
                            href={`tel:${dial}`}
                            title={`Call ${dial}`}
                            className="inline-flex items-center gap-1 rounded-ws-xs border border-ws-border bg-ws-surface px-2 py-1.5 text-[11px] font-semibold text-ws-ink-secondary hover:bg-ws-hover"
                          >
                            <Phone className="h-3 w-3" /> Call
                          </a>
                        )}
                        {conn.email && (
                          <a
                            href={`mailto:${conn.email}`}
                            title={`Email ${conn.email}`}
                            className="inline-flex items-center gap-1 rounded-ws-xs border border-ws-border bg-ws-surface px-2 py-1.5 text-[11px] font-semibold text-ws-ink-secondary hover:bg-ws-hover"
                          >
                            <Mail className="h-3 w-3" /> Email
                          </a>
                        )}
                        {webHref && (
                          <a
                            href={webHref}
                            target="_blank"
                            rel="noreferrer"
                            title="Visit website"
                            className="p-1.5 rounded-ws-xs border border-ws-border bg-ws-surface text-ws-ink-secondary hover:bg-ws-hover"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        {tab === 'brokerage' && conn.created_by !== user?.id && (
                          <button
                            type="button"
                            disabled={!!conn.in_my_network}
                            onClick={() => void handleNetworkAction(conn.id, 'save')}
                            className="rounded-ws-xs bg-ws-success-soft px-2 py-1.5 text-[11px] font-semibold text-ws-success disabled:opacity-50 cursor-pointer"
                          >
                            {conn.in_my_network ? 'Saved' : '+ My Network'}
                          </button>
                        )}
                        {!!conn.is_private && ['admin', 'broker'].includes(user?.role || '') && (
                          <button
                            type="button"
                            onClick={() => void handleNetworkAction(conn.id, 'share')}
                            title="Share to Brokerage Network"
                            className="rounded-ws-xs bg-ws-success-soft px-2 py-1.5 text-[11px] font-semibold text-ws-success cursor-pointer"
                          >
                            Share
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedConnection(conn)
                            setIsReferralModalOpen(true)
                          }}
                          title="Create client introduction"
                          className="p-1.5 rounded-ws-xs text-ws-link hover:bg-ws-hover cursor-pointer"
                        >
                          <Send className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyConnection(conn)}
                          title="Copy contact details"
                          className="p-1.5 rounded-ws-xs text-ws-ink-muted hover:bg-ws-hover hover:text-ws-ink cursor-pointer"
                        >
                          {copiedConnectionId === conn.id ? (
                            <Check className="h-3.5 w-3.5 text-ws-success" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {['admin', 'broker'].includes(user?.role || '') && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(conn.id)}
                            title="Delete connection"
                            className="p-1.5 rounded-ws-xs text-ws-ink-muted hover:bg-ws-danger-soft hover:text-ws-danger cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {activeItemsTotal > 0 && (
            <Pagination
              page={directoryPage}
              totalPages={directoryTotalPages}
              totalItems={activeItemsTotal}
              pageSize={DIRECTORY_PAGE_SIZE}
              onPageChange={setDirectoryPage}
              className="mt-4 border border-ws-border bg-ws-surface rounded-ws-md px-4 py-3 flex items-center justify-between text-xs text-ws-ink-muted"
            />
          )}
        </div>
      )}


      {tab === 'team' && (
        <div className="space-y-6">
          {/* Team Builder Banner & Actions */}
          <div className="bg-gradient-to-r from-brand-navy via-brand-navy-light to-blue-950 rounded-2xl p-6 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="bg-brand-gold/20 text-brand-gold text-xs font-extrabold uppercase px-2.5 py-0.5 rounded-full border border-brand-gold/30">
                  Customizable Client Referral Package
                </span>
                <span className="text-xs text-gray-300 font-medium">Unlimited Specialists</span>
              </div>
              <h3 className="text-xl font-extrabold text-white">Curate Your Custom Preferred Specialist Team</h3>
              <p className="text-xs text-gray-300 max-w-xl mt-1">
                Add as many specialists as you need per category (Attorneys, Inspectors, Lenders, Contractors, etc.). Generate a branded presentation package card for buyers and sellers with single-click PDF export!
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={handleAddTeamMember}
                className="flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white font-bold text-sm px-4 py-2.5 rounded-xl border border-white/20 transition-all"
              >
                <UserPlus className="h-4 w-4 text-brand-gold" /> + Add Specialist Slot
              </button>
              <button
                onClick={() => setIsTeamPreviewOpen(true)}
                className="flex items-center gap-2 bg-brand-gold hover:bg-amber-400 text-brand-navy font-extrabold text-sm px-4 py-2.5 rounded-xl shadow-md transition-all transform hover:scale-[1.02]"
              >
                <Eye className="h-4 w-4" /> Live Client Preview
              </button>
              <button
                onClick={handlePrintTeamPackage}
                className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm px-4 py-2.5 rounded-xl shadow-md transition-all"
              >
                <Printer className="h-4 w-4 text-white" /> Print / Export PDF
              </button>

            </div>
          </div>

          {/* Dynamic Specialist Selection Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {customTeamMembers.map((member, idx) => {
              const selectedConn = connections.find((c: any) => c.id === member.connectionId)

              return (
                <div key={member.id} className="bg-white rounded-2xl p-5 border border-gray-200 shadow-card hover:shadow-md transition-all relative group">
                  <div className="flex items-center justify-between mb-3 pb-3 border-b border-gray-100 gap-2">
                    <div className="flex items-center gap-2 flex-1">
                      <span className="h-6 w-6 rounded-full bg-brand-navy/10 text-brand-navy font-bold text-xs flex items-center justify-center flex-shrink-0">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        value={member.roleTitle}
                        onChange={(e) => handleUpdateMember(member.id, { roleTitle: e.target.value })}
                        placeholder="Role Title (e.g. Closing Attorney)"
                        className="font-extrabold text-gray-900 text-sm border-b border-transparent hover:border-gray-300 focus:border-brand-navy focus:outline-none bg-transparent py-0.5 px-1 rounded w-full"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveMember(member.id)}
                      className="text-gray-400 hover:text-red-500 p-1.5 rounded-lg hover:bg-red-50 transition-colors flex-shrink-0"
                      title="Remove Specialist Slot"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <label className="block text-xs font-semibold text-gray-500 mb-1.5">
                    Select Network Specialist:
                  </label>
                  <select
                    value={member.connectionId}
                    onChange={(e) => handleUpdateMember(member.id, { connectionId: e.target.value })}
                    className="w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-semibold bg-white text-gray-800 focus:ring-2 focus:ring-brand-navy focus:outline-none mb-3"
                  >
                    <option value="">-- Choose Connection --</option>
                    {connections.map((c: any) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.company ? `(${c.company})` : ''} - {c.title || c.type}
                      </option>
                    ))}
                  </select>

                  {/* Selected Card Details */}
                  {selectedConn ? (
                    <div className="p-3 bg-brand-navy/5 rounded-xl border border-brand-navy/10 text-xs space-y-1.5">
                      <div className="flex items-center justify-between">
                        <p className="font-extrabold text-brand-navy text-sm">{selectedConn.name}</p>
                        {selectedConn.experience_rating && (
                          <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                            ★ {selectedConn.experience_rating}/5
                          </span>
                        )}
                      </div>
                      <p className="text-gray-600 font-semibold">{selectedConn.title || member.roleTitle}</p>
                      {selectedConn.company && (
                        <p className="text-gray-500 flex items-center gap-1">
                          <Building2 className="h-3 w-3 text-gray-400" /> {selectedConn.company}
                        </p>
                      )}
                      <div className="pt-1.5 flex flex-wrap gap-2 text-[11px]">
                        {selectedConn.phone && (
                          <a href={`tel:${selectedConn.phone}`} className="text-brand-navy font-bold hover:underline flex items-center gap-1">
                            <Phone className="h-3 w-3" /> {selectedConn.phone}
                          </a>
                        )}
                        {selectedConn.email && (
                          <a href={`mailto:${selectedConn.email}`} className="text-blue-600 font-bold hover:underline flex items-center gap-1 truncate">
                            <Mail className="h-3 w-3" /> {selectedConn.email}
                          </a>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 bg-gray-50 rounded-xl border border-dashed border-gray-200 text-center text-xs text-gray-400">
                      Slot empty — select a connection above to include in client referral cards.
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={handleAddTeamMember}
              className="inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-navy-light text-white font-bold text-xs px-5 py-2.5 rounded-xl shadow-sm transition-all"
            >
              <UserPlus className="h-4 w-4 text-brand-gold" /> + Add Another Specialist Slot
            </button>
          </div>
        </div>
      )}


      {tab === 'referrals' && (

        /* Private referral tracking */
        <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-gray-100">
            <h3 className="font-bold text-gray-800 flex items-center gap-2">
              <FileText className="h-5 w-5 text-blue-600" />
              Private Client Introductions
            </h3>
            {['admin', 'broker'].includes(user?.role || '') && (
              <select
                value={referralCreatedByFilter}
                onChange={(e) => {
                  const sender = e.target.value
                  setReferralCreatedByFilter(sender)
                  fetchReferrals(sender)
                }}
                className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none"
                aria-label="Filter introductions by sender"
              >
                <option value="me">My introductions</option>
                <option value="all">Brokerage oversight</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs font-semibold text-gray-400 border-b border-gray-100 text-left bg-gray-50/50">
                  <th className="px-6 py-4">Client Name</th>
                  <th className="px-6 py-4">Client Need</th>
                  <th className="px-6 py-4">Introduced By</th>
                  <th className="px-6 py-4">Connection</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4">Experience</th>
                  <th className="px-6 py-4">Notes</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {pagedReferrals.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50/30 transition-colors">
                    <td className="px-6 py-4 font-semibold text-gray-800">
                      <p>{r.client_name}</p>
                      <p className="text-xs font-normal text-gray-400">{r.client_email} | {r.client_phone}</p>
                    </td>
                    <td className="px-6 py-4">
                      <span className={clsx(
                        'text-xs font-semibold px-2 py-0.5 rounded-full capitalize',
                        r.referral_type === 'buy' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                      )}>
                        {r.referral_type === 'buy' ? 'Buying client' : 'Selling client'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-gray-600 font-medium">{r.sender_name}</td>
                    <td className="px-6 py-4 font-medium text-gray-800">
                      <p>{r.connection_name}</p>
                      <span className="text-[10px] uppercase font-bold text-gray-400">{r.connection_type}</span>
                    </td>
                    <td className="px-6 py-4">
                      <span className={clsx(
                        'text-xs font-semibold px-2.5 py-0.5 rounded-full capitalize',
                        r.status === 'pending' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                        r.status === 'accepted' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
                        r.status === 'completed' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'
                      )}>
                        {INTRODUCTION_STATUS_LABELS[r.status] || r.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-xs text-gray-600">{r.experience_rating ? `${r.experience_rating}/5` : '—'}</td>
                    <td className="px-6 py-4 text-xs text-gray-500 max-w-[200px] truncate" title={r.notes}>{r.notes || 'No notes'}</td>
                    <td className="px-6 py-4 text-right">
                      {r.status === 'pending' && (
                        <div className="flex gap-1.5 justify-end">
                          <button
                            onClick={() => handleUpdateReferralStatus(r.id, 'accepted')}
                            className="bg-blue-600 hover:bg-blue-700 text-white p-1 rounded-lg transition-colors"
                            title="Mark in progress"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleUpdateReferralStatus(r.id, 'rejected')}
                            className="bg-red-50 text-red-600 hover:bg-red-100 p-1 rounded-lg transition-colors"
                            title="Mark declined"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                      {r.status === 'accepted' && (
                        <button
                          onClick={() => handleUpdateReferralStatus(r.id, 'completed')}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-2 py-1 rounded-lg transition-colors"
                        >
                          Mark Completed
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {referrals.length === 0 && (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-gray-400">
                      No introductions logged in this view. Create one from a connection card.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {referrals.length > 0 && (
            <Pagination
              page={referralPage}
              totalPages={referralTotalPages}
              totalItems={referrals.length}
              pageSize={REFERRAL_PAGE_SIZE}
              onPageChange={setReferralPage}
              className="border-t border-gray-100 px-6 py-3 flex items-center justify-between text-xs text-gray-500"
            />
          )}
        </div>
      )}

      {/* Create client introduction modal */}
      {isReferralModalOpen && selectedConnection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-100 p-6">
              <div>
                <h2 className="text-lg font-bold text-gray-900">Create Client Introduction</h2>
                <p className="text-xs text-gray-500">To: {selectedConnection.name} ({selectedConnection.type})</p>
              </div>
              <button onClick={() => { setIsReferralModalOpen(false); setSelectedConnection(null); }} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100">
                ✕
              </button>
            </div>

            <form onSubmit={handleSendReferral} className="p-6 space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">CRM Person *</label>
                <select required name="crm_contact_id" defaultValue="" className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm focus:border-blue-500 focus:outline-none">
                  <option value="" disabled>Select an existing CRM person</option>
                  {crmContacts.map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {`${contact.first_name} ${contact.last_name}`.trim()} — {contact.email || contact.phone || contact.type || 'CRM contact'}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-xs text-gray-500">Contact details come from CRM, so they are not entered or duplicated here.</p>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Client Need</label>
                <select name="referral_type" className="w-full rounded-lg border border-gray-300 px-4 py-2 text-sm focus:border-blue-500 focus:outline-none bg-white">
                  <option value="buy">Buying Client (Giving a buyer)</option>
                  <option value="sell">Selling Client (Giving a seller/listing)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">Notes & Deal Details</label>
                <textarea name="notes" placeholder="Client is looking for inspection/contracting work on their new property..." rows={3} className="w-full rounded-lg border border-gray-300 px-4 py-2 text-sm focus:border-blue-500 focus:outline-none" />
              </div>
              <div className="mt-6 flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => { setIsReferralModalOpen(false); setSelectedConnection(null); }} className="rounded-lg px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100">Cancel</button>
                <button type="submit" className="rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2 text-sm font-medium text-white">Create Introduction</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isModalOpen && (
        <NewConnectionModal
          initialData={{ is_private: true }}
          onClose={() => setIsModalOpen(false)}
          onSuccess={() => {
            setIsModalOpen(false)
            fetchConnections()
          }}
        />
      )}

      {/* Client introduction confirmation */}
      {handshakeNotice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl overflow-hidden border border-gray-200">
            <div className="p-6 bg-emerald-600 text-white text-center">
              <div className="h-12 w-12 rounded-full bg-white/20 flex items-center justify-center mx-auto mb-3 text-white">
                <Check className="h-6 w-6" />
              </div>
              <h3 className="font-extrabold text-xl">Client Introduction Created</h3>
              <p className="text-xs text-emerald-100 mt-1">Tracked record logged in database</p>
            </div>

            <div className="p-6 space-y-4 text-center">
              <p className="text-sm text-gray-700">
                You referred client <strong>"{handshakeNotice.clientName}"</strong> to vendor <strong>"{handshakeNotice.vendorName}"</strong>.
              </p>

              <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 text-xs text-gray-600">
                <p className="font-bold text-gray-800 mb-1">Send the introduction when ready</p>
                <p>Open a pre-filled email or text, review it, and send it from your own account.</p>
              </div>

              <div className="flex flex-col gap-2.5 pt-2">
                {handshakeNotice.vendorEmail && (
                  <a
                    href={handshakeNotice.mailtoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-brand-navy hover:bg-brand-navy-light text-white font-bold text-sm py-2.5 shadow-md transition-colors"
                  >
                    <Mail className="h-4 w-4 text-brand-gold" /> Send Email Introduction
                  </a>
                )}
                {handshakeNotice.vendorPhone && (
                  <a
                    href={handshakeNotice.smsUrl}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm py-2.5 shadow-md transition-colors"
                  >
                    <Phone className="h-4 w-4 text-white" /> Send SMS Introduction
                  </a>
                )}
                <button
                  onClick={() => setHandshakeNotice(null)}
                  className="w-full rounded-xl border border-gray-200 text-gray-700 font-semibold text-sm py-2 hover:bg-gray-50 transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Team Client Referral Package Modal & Printable PDF */}
      {isTeamPreviewOpen && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/70 backdrop-blur-md p-4 overflow-y-auto print:p-0 print:bg-white print:static print:inset-auto">
          <style>{`
            @media print {
              body * { visibility: hidden !important; }
              #printable-team-package, #printable-team-package * { visibility: visible !important; }
              #printable-team-package {
                position: absolute !important;
                left: 0 !important;
                top: 0 !important;
                width: 100% !important;
                margin: 0 !important;
                padding: 16px !important;
                background: #ffffff !important;
                border: none !important;
                box-shadow: none !important;
              }
              .print-hide { display: none !important; }
              .print-avoid-break { break-inside: avoid !important; page-break-inside: avoid !important; }
            }
          `}</style>

          <div id="printable-team-package" className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl overflow-hidden border border-gray-200 my-8 print:shadow-none print:border-none print:w-full print:max-w-none print:my-0">
            {/* Modal Header Actions (Hidden when printing) */}
            <div className="bg-gray-900 text-white px-6 py-4 flex items-center justify-between print:hidden print-hide">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-brand-gold" />
                <span className="font-extrabold text-sm tracking-wide">YOUR PREFERRED REAL ESTATE TEAM PACKAGE</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handlePrintTeamPackage}
                  className="inline-flex items-center gap-1.5 bg-brand-gold hover:bg-amber-400 text-brand-navy font-bold text-xs px-3.5 py-1.5 rounded-xl transition-all shadow-sm"
                >
                  <Printer className="h-4 w-4" /> Print / Save PDF
                </button>

                <button
                  onClick={() => setIsTeamPreviewOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-gray-800 text-gray-400 transition-colors"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Printable Referral Card Content */}
            <div className="p-8 space-y-6 print:p-6">
              {/* Agent Branding Banner */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-brand-navy/10 pb-6 print-avoid-break">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="bg-brand-navy text-brand-gold text-[10px] font-extrabold uppercase px-2 py-0.5 rounded tracking-widest">
                      PRIME AMERICA REAL ESTATE
                    </span>
                    <span className="text-xs font-semibold text-gray-500">Official Client Referral Package</span>
                  </div>
                  <h2 className="text-2xl font-black text-brand-navy tracking-tight">Your Recommended Real Estate Specialist Team</h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Curated by {user?.name || 'Your Prime America Agent'} for your property transaction.
                  </p>
                </div>

                <div className="p-3 bg-brand-navy/5 rounded-2xl border border-brand-navy/10 text-xs">
                  <p className="font-bold text-brand-navy">{user?.name || 'Prime America Agent'}</p>
                  <p className="text-gray-500 text-[11px]">
                    {getClientFacingTitle(user)}
                  </p>
                  {user?.email && <p className="text-gray-600 font-medium text-[11px]">{user.email}</p>}
                </div>
              </div>

              {/* Dynamic Specialist Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print:grid-cols-2">
                {customTeamMembers.map((member) => {
                  const conn = connections.find((c: any) => c.id === member.connectionId)

                  if (!conn) {
                    return (
                      <div key={member.id} className="p-4 rounded-2xl border border-dashed border-gray-200 bg-gray-50 text-center text-xs text-gray-400 print-avoid-break">
                        <p className="font-bold text-gray-500 mb-0.5">{member.roleTitle}</p>
                        <p className="text-[11px]">Specialist pending selection</p>
                      </div>
                    )
                  }

                  return (
                    <div key={member.id} className="p-5 rounded-2xl border border-gray-200 bg-white shadow-xs flex flex-col justify-between space-y-3 print-avoid-break">
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="bg-brand-navy/10 text-brand-navy text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full">
                            {member.roleTitle}
                          </span>
                          {conn.experience_rating && (
                            <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                              ★ {conn.experience_rating}/5 Rated
                            </span>
                          )}
                        </div>
                        <h4 className="font-extrabold text-gray-900 text-base">{conn.name}</h4>
                        {conn.company && <p className="text-xs font-semibold text-gray-600">{conn.company}</p>}
                        {conn.title && <p className="text-xs text-gray-500">{conn.title}</p>}
                      </div>

                      <div className="pt-2 border-t border-gray-100 space-y-1 text-xs">
                        {conn.phone && (
                          <a href={`tel:${conn.phone}`} className="flex items-center gap-1.5 text-brand-navy font-bold hover:underline">
                            <Phone className="h-3.5 w-3.5 text-brand-navy flex-shrink-0" /> {conn.phone}
                          </a>
                        )}
                        {conn.email && (
                          <a href={`mailto:${conn.email}`} className="flex items-center gap-1.5 text-blue-600 font-semibold hover:underline truncate">
                            <Mail className="h-3.5 w-3.5 text-blue-500 flex-shrink-0" /> {conn.email}
                          </a>
                        )}
                        {conn.address && (
                          <p className="text-gray-500 text-[11px] flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" /> {conn.address}
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Footer Note */}
              <div className="pt-4 border-t border-gray-100 flex flex-col sm:flex-row items-center justify-between text-[11px] text-gray-400 gap-2 print-avoid-break">
                <p>© {new Date().getFullYear()} Prime America Real Estate — Verified Vendor Network</p>
                <p className="font-medium">Confidential & Prepared exclusively for client reference.</p>
              </div>
            </div>
          </div>
        </div>
      )}


      {/* Image Lightbox */}
      {enlargedImage && (
        <div
          className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEnlargedImage(null)}
        >
          <div className="relative max-w-3xl max-h-[90vh] flex items-center justify-center" onClick={e => e.stopPropagation()}>
            <img src={enlargedImage} alt="Enlarged" className="max-h-[85vh] max-w-full rounded-2xl shadow-2xl object-contain" />
            <button
              onClick={() => setEnlargedImage(null)}
              className="absolute -top-3 -right-3 bg-white rounded-full p-1.5 shadow-lg hover:bg-gray-100 transition-colors"
            >
              <X className="h-4 w-4 text-gray-600" />
            </button>
          </div>
        </div>
      )}

    </Layout>
  )
}
