import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Download,
  Mail,
  Plus,
  Search,
  Send,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import clsx from 'clsx'
import { Layout } from '@/components/layout/Layout'
import { SkeletonTable } from '@/components/common/SkeletonLoader'
import { useAuth } from '@/context/AuthContext'
import { apiFetch } from '@/utils/api'
import { confirmAction, toast } from '@/lib/feedback'

type MailingList = {
  id: string
  name: string
  description: string | null
  channel: string
  member_count?: number
  created_by: string
  created_by_name: string
  is_shared: number
}

type SharedUser = {
  id: string
  name: string
  email: string
}

type Contact = {
  id: string
  first_name: string
  last_name: string
  email: string | null
  type: string
  status: string
}

type UserTarget = {
  id: string
  name: string
  role: string
  email: string
}

export function CRMMailingListsPage() {
  const navigate = useNavigate()
  const { user, can } = useAuth()
  const [loading, setLoading] = useState(true)
  const [lists, setLists] = useState<MailingList[]>([])
  const [selectedListId, setSelectedListId] = useState('')
  const [members, setMembers] = useState<Contact[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [selectedContactIds, setSelectedContactIds] = useState<Set<string>>(new Set())
  const [users, setUsers] = useState<UserTarget[]>([])
  const [channelFilter, setChannelFilter] = useState<'email' | 'mail'>('email')
  const [contactSearch, setContactSearch] = useState('')
  const [memberSearch, setMemberSearch] = useState('')
  const [createdByFilter, setCreatedByFilter] = useState<'all' | 'me' | string>(() => {
    if (!user) return 'all'
    return ['admin', 'broker'].includes(user.role) ? 'me' : 'all'
  })
  const [showOtherUsers, setShowOtherUsers] = useState(false)

  const [newListName, setNewListName] = useState('')
  const [newListDescription, setNewListDescription] = useState('')
  const [creating, setCreating] = useState(false)

  const [shareListId, setShareListId] = useState<string | null>(null)
  const [userSearch, setUserSearch] = useState('')
  const [allUsers, setAllUsers] = useState<SharedUser[]>([])
  const [selectedShareIds, setSelectedShareIds] = useState<Set<string>>(new Set())
  const [savingShares, setSavingShares] = useState(false)

  const filteredLists = useMemo(
    () => lists.filter((l) => l.channel === channelFilter),
    [lists, channelFilter],
  )
  const selectedList = useMemo(
    () => lists.find((l) => l.id === selectedListId) || null,
    [lists, selectedListId],
  )

  const memberIds = useMemo(() => new Set(members.map((m) => m.id)), [members])

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase()
    return contacts.filter((c) => {
      if (memberIds.has(c.id)) return false
      if (!q) return true
      return (
        `${c.first_name} ${c.last_name}`.toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        c.type.toLowerCase().includes(q)
      )
    })
  }, [contacts, contactSearch, memberIds])

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase()
    if (!q) return members
    return members.filter(
      (m) =>
        `${m.first_name} ${m.last_name}`.toLowerCase().includes(q) ||
        (m.email || '').toLowerCase().includes(q) ||
        m.type.toLowerCase().includes(q),
    )
  }, [members, memberSearch])

  const loadLists = async (filter?: string) => {
    const params = new URLSearchParams()
    if (['admin', 'broker'].includes(user?.role || '') && filter && filter !== 'all') {
      params.set('created_by', filter)
    }
    const qs = params.toString()
    const data = await apiFetch(`/api/contacts/lists${qs ? `?${qs}` : ''}`)
    setLists(Array.isArray(data) ? data : [])
    if (!selectedListId && Array.isArray(data) && data[0]?.id) {
      setSelectedListId(data[0].id)
    }
  }

  const loadContacts = async () => {
    const params = new URLSearchParams({ page: '1', limit: '100' })
    if (['admin', 'broker'].includes(user?.role || '') && createdByFilter !== 'all') {
      params.set('assigned_to', createdByFilter === 'me' ? user?.id || '' : createdByFilter)
    }
    const data = await apiFetch(`/api/contacts?${params.toString()}`)
    setContacts(Array.isArray(data.contacts) ? data.contacts : [])
  }

  const loadUsers = async () => {
    if (!['admin', 'broker'].includes(user?.role || '')) {
      setUsers([])
      return
    }
    const data = await apiFetch('/api/contacts/tools/users')
    setUsers(Array.isArray(data) ? data : [])
  }

  const loadMembers = async (listId: string) => {
    if (!listId) {
      setMembers([])
      return
    }
    const data = await apiFetch(`/api/contacts/lists/${listId}/members`)
    setMembers(Array.isArray(data) ? data : [])
  }

  const loadAll = async () => {
    setLoading(true)
    try {
      await Promise.all([loadLists(createdByFilter), loadContacts(), loadUsers()])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (user) {
      setCreatedByFilter(['admin', 'broker'].includes(user.role) ? 'me' : 'all')
    }
  }, [user?.id, user?.role])

  useEffect(() => {
    if (user) {
      loadAll()
      setSelectedContactIds(new Set())
    }
  }, [user, createdByFilter])

  useEffect(() => {
    if (selectedListId && !filteredLists.find((l) => l.id === selectedListId)) {
      setSelectedListId(filteredLists[0]?.id || '')
    }
  }, [channelFilter, filteredLists, selectedListId])

  useEffect(() => {
    if (selectedListId) loadMembers(selectedListId)
  }, [selectedListId])

  const createList = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newListName.trim()) return
    setCreating(true)
    try {
      await apiFetch('/api/contacts/lists', {
        method: 'POST',
        body: JSON.stringify({
          name: newListName.trim(),
          description: newListDescription || null,
          channel: channelFilter,
        }),
      })
      toast.success(`Created list "${newListName.trim()}".`)
      setNewListName('')
      setNewListDescription('')
      await loadLists(createdByFilter)
    } catch (e: any) {
      toast.error(e?.message || 'Unable to create list.')
    } finally {
      setCreating(false)
    }
  }

  const deleteList = async (listId: string, name: string) => {
    if (!(await confirmAction(`Delete mailing list "${name}"?`))) return
    try {
      await apiFetch(`/api/contacts/lists/${listId}`, { method: 'DELETE' })
      toast.success(`Deleted list "${name}".`)
      if (selectedListId === listId) setSelectedListId('')
      await loadLists(createdByFilter)
      setMembers([])
    } catch (e: any) {
      toast.error(e?.message || 'Unable to delete list.')
    }
  }

  const toggleContact = (id: string, checked: boolean) => {
    setSelectedContactIds((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const addSelectedToList = async () => {
    if (!selectedListId || selectedContactIds.size === 0) return
    const count = selectedContactIds.size
    try {
      await apiFetch(`/api/contacts/lists/${selectedListId}/members`, {
        method: 'POST',
        body: JSON.stringify({ contactIds: Array.from(selectedContactIds) }),
      })
      setSelectedContactIds(new Set())
      toast.success(`Added ${count} contact${count === 1 ? '' : 's'} to list.`)
      await loadMembers(selectedListId)
      await loadLists(createdByFilter)
    } catch (e: any) {
      toast.error(e?.message || 'Unable to add contacts to list.')
    }
  }

  const removeMember = async (contactId: string) => {
    if (!selectedListId) return
    try {
      await apiFetch(`/api/contacts/lists/${selectedListId}/members/${contactId}`, {
        method: 'DELETE',
      })
      toast.info('Removed member from list.')
      await loadMembers(selectedListId)
      await loadLists(createdByFilter)
    } catch (e: any) {
      toast.error(e?.message || 'Unable to remove member.')
    }
  }

  const openShareModal = async (listId: string) => {
    setShareListId(listId)
    setUserSearch('')
    setSelectedShareIds(new Set())
    try {
      const [shares, teamUsers] = await Promise.all([
        apiFetch(`/api/contacts/lists/${listId}/shares`),
        apiFetch('/api/contacts/tools/users'),
      ])
      setAllUsers(Array.isArray(teamUsers) ? teamUsers : [])
      setSelectedShareIds(new Set((Array.isArray(shares) ? shares : []).map((s: any) => s.id)))
    } catch (e: any) {
      toast.error(e?.message || 'Unable to load share settings.')
    }
  }

  const exportMembers = async () => {
    if (!selectedListId || !selectedList || !members.length) return
    try {
      const ids = members.map((m) => m.id)
      const data = await apiFetch('/api/contacts/bulk/export', {
        method: 'POST',
        body: JSON.stringify({ contactIds: ids, channel: selectedList.channel }),
      })
      const blob = new Blob([data.csv], { type: 'text/csv;charset=utf-8;' })
      const href = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = href
      a.download = data.filename || 'mailing-list-members.csv'
      a.click()
      URL.revokeObjectURL(href)
      toast.success(`Exported ${members.length} members to CSV.`)
    } catch (e: any) {
      toast.error(e?.message || 'Unable to export members.')
    }
  }

  return (
    <Layout title="Mailing & Email Marketing Lists">
      <div className="space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-ws-border pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-ws-md border border-ws-border bg-ws-primary-soft text-ws-primary">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-ws-ink-strong">
                Mailing &amp; Email Lists
              </h2>
              <p className="text-sm text-ws-ink-muted">
                Organize segmented contact lists for email campaigns, direct mail, and team sharing.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/marketing/crm')}
              className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> CRM
            </button>
            {selectedList && members.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/marketing/campaigns?sourceBook=crm_list&mailingListId=${encodeURIComponent(selectedList.id)}&count=${members.length}`,
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-2 text-xs font-semibold text-white hover:bg-ws-primary-hover cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" /> Start Outreach ({members.length})
              </button>
            )}
            {selectedList &&
              (user?.role === 'admin' || (user?.role === 'broker' && can('crm', 'export'))) && (
                <button
                  type="button"
                  disabled={!members.length}
                  onClick={exportMembers}
                  className="inline-flex items-center gap-1.5 rounded-ws-sm border border-ws-border bg-ws-surface px-3 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover disabled:opacity-40 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </button>
              )}
          </div>
        </header>

        {loading ? (
          <div className="rounded-ws-lg border border-ws-border bg-ws-surface p-6">
            <SkeletonTable rows={6} cols={4} />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left: List Manager */}
            <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-ws-ink-strong">Lists</h3>
                <span className="text-xs font-medium text-ws-ink-muted tabular-nums">
                  {filteredLists.length} {channelFilter}
                </span>
              </div>

              <div className="grid grid-cols-2 rounded-ws-sm border border-ws-border bg-ws-subtle p-0.5">
                {(['email', 'mail'] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setChannelFilter(ch)}
                    className={clsx(
                      'rounded-ws-xs py-1.5 text-xs font-semibold capitalize transition-all cursor-pointer',
                      channelFilter === ch
                        ? 'bg-ws-surface text-ws-ink-strong shadow-2xs'
                        : 'text-ws-ink-muted hover:text-ws-ink',
                    )}
                  >
                    {ch === 'email' ? 'Email Lists' : 'Direct Mail'}
                  </button>
                ))}
              </div>

              {['admin', 'broker'].includes(user?.role || '') && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 rounded-ws-sm border border-ws-border bg-ws-subtle p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCreatedByFilter('me')
                        setShowOtherUsers(false)
                      }}
                      className={clsx(
                        'rounded-ws-xs py-1.5 text-xs font-semibold transition-all cursor-pointer',
                        createdByFilter === 'me' && !showOtherUsers
                          ? 'bg-ws-surface text-ws-ink-strong shadow-2xs'
                          : 'text-ws-ink-muted hover:text-ws-ink',
                      )}
                    >
                      Created by me
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatedByFilter('all')
                        setShowOtherUsers(true)
                      }}
                      className={clsx(
                        'rounded-ws-xs py-1.5 text-xs font-semibold transition-all cursor-pointer',
                        showOtherUsers
                          ? 'bg-ws-surface text-ws-ink-strong shadow-2xs'
                          : 'text-ws-ink-muted hover:text-ws-ink',
                      )}
                    >
                      Team lists
                    </button>
                  </div>
                  {showOtherUsers && (
                    <select
                      value={createdByFilter}
                      onChange={(e) => setCreatedByFilter(e.target.value)}
                      className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-xs text-ws-ink-strong"
                    >
                      <option value="all">All Users</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <form onSubmit={createList} className="space-y-2 rounded-ws-md border border-ws-border-subtle bg-ws-subtle/50 p-3">
                <input
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  placeholder="New list name…"
                  className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-xs text-ws-ink-strong focus:outline-none focus:ring-2 focus:ring-ws-primary/20"
                />
                <input
                  value={newListDescription}
                  onChange={(e) => setNewListDescription(e.target.value)}
                  placeholder="Description (optional)"
                  className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-1.5 text-xs text-ws-ink-strong focus:outline-none focus:ring-2 focus:ring-ws-primary/20"
                />
                <button
                  type="submit"
                  disabled={creating || !newListName.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-ws-sm bg-ws-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-ws-primary-hover disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> {creating ? 'Creating…' : 'Create List'}
                </button>
              </form>

              <div className="space-y-1.5 max-h-[420px] overflow-auto pr-1">
                {filteredLists.map((l) => (
                  <div
                    key={l.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedListId(l.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setSelectedListId(l.id)
                      }
                    }}
                    className={clsx(
                      'w-full rounded-ws-md border px-3 py-2.5 text-left transition-colors cursor-pointer',
                      selectedListId === l.id
                        ? 'border-ws-primary bg-ws-primary-soft/60'
                        : 'border-ws-border-subtle hover:bg-ws-hover',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-ws-ink-strong truncate">{l.name}</p>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        {l.created_by === user?.id && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              openShareModal(l.id)
                            }}
                            title="Share list"
                            className="rounded-ws-xs p-1 text-ws-ink-muted hover:bg-ws-surface hover:text-ws-link cursor-pointer"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            deleteList(l.id, l.name)
                          }}
                          title="Delete list"
                          className="rounded-ws-xs p-1 text-ws-ink-muted hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-ws-ink-muted mt-0.5">
                      {l.member_count || 0} members · {l.created_by_name}
                    </p>
                  </div>
                ))}
                {filteredLists.length === 0 && (
                  <p className="py-6 text-center text-xs text-ws-ink-muted">
                    No {channelFilter} lists yet.
                  </p>
                )}
              </div>
            </section>

            {/* Right: Members & Add Contacts */}
            <section className="rounded-ws-lg border border-ws-border bg-ws-surface p-5 shadow-2xs lg:col-span-2 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ws-border-subtle pb-3">
                <div>
                  <h3 className="text-sm font-bold text-ws-ink-strong">
                    {selectedList ? selectedList.name : 'Select a list'}
                  </h3>
                  {selectedList?.description && (
                    <p className="text-xs text-ws-ink-muted mt-0.5">{selectedList.description}</p>
                  )}
                </div>
                {selectedList && (
                  <span className="rounded-full bg-ws-subtle border border-ws-border px-2.5 py-0.5 text-[11px] font-semibold text-ws-ink-secondary tabular-nums">
                    {members.length} {members.length === 1 ? 'member' : 'members'}
                  </span>
                )}
              </div>

              {selectedList ? (
                <>
                  {/* Add Contacts */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-ws-ink-muted">
                        Add Contacts to List
                      </p>
                      <div className="relative w-full sm:w-56">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ws-ink-muted" />
                        <input
                          type="search"
                          value={contactSearch}
                          onChange={(e) => setContactSearch(e.target.value)}
                          placeholder="Search contacts…"
                          className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface pl-8 pr-3 py-1.5 text-xs text-ws-ink-strong"
                        />
                      </div>
                    </div>

                    <div className="max-h-[210px] overflow-auto rounded-ws-md border border-ws-border">
                      <table className="w-full text-xs">
                        <thead className="sticky top-0 bg-ws-subtle border-b border-ws-border text-ws-ink-muted">
                          <tr>
                            <th className="px-3 py-2 text-left w-10">
                              <input
                                type="checkbox"
                                aria-label="Select all visible contacts"
                                checked={
                                  filteredContacts.length > 0 &&
                                  filteredContacts.every((c) => selectedContactIds.has(c.id))
                                }
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedContactIds(new Set(filteredContacts.map((c) => c.id)))
                                  } else {
                                    setSelectedContactIds(new Set())
                                  }
                                }}
                              />
                            </th>
                            <th className="px-3 py-2 text-left font-semibold">Contact</th>
                            <th className="px-3 py-2 text-left font-semibold">Type</th>
                            <th className="px-3 py-2 text-left font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-ws-border-subtle">
                          {filteredContacts.map((c) => (
                            <tr key={c.id} className="hover:bg-ws-subtle/60">
                              <td className="px-3 py-2">
                                <input
                                  type="checkbox"
                                  checked={selectedContactIds.has(c.id)}
                                  onChange={(e) => toggleContact(c.id, e.target.checked)}
                                />
                              </td>
                              <td className="px-3 py-2 font-medium text-ws-ink-strong">
                                {c.first_name} {c.last_name}
                                {c.email && (
                                  <span className="block text-[11px] font-normal text-ws-ink-muted">
                                    {c.email}
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2 capitalize text-ws-ink-secondary">{c.type}</td>
                              <td className="px-3 py-2 capitalize text-ws-ink-muted">{c.status}</td>
                            </tr>
                          ))}
                          {filteredContacts.length === 0 && (
                            <tr>
                              <td colSpan={4} className="px-3 py-5 text-center text-ws-ink-muted">
                                {contactSearch
                                  ? 'No matching contacts available to add.'
                                  : 'All loaded contacts are already in this list.'}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    <button
                      type="button"
                      onClick={addSelectedToList}
                      disabled={selectedContactIds.size === 0}
                      className="inline-flex items-center gap-1.5 rounded-ws-sm bg-ws-primary px-3.5 py-2 text-xs font-semibold text-white hover:bg-ws-primary-hover disabled:opacity-40 cursor-pointer"
                    >
                      <Users className="h-3.5 w-3.5" />
                      Add Selected ({selectedContactIds.size})
                    </button>
                  </div>

                  {/* Current Members */}
                  <div className="space-y-2.5 pt-2 border-t border-ws-border-subtle">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-ws-ink-muted">
                        Current Members ({members.length})
                      </p>
                      {members.length > 0 && (
                        <div className="relative w-full sm:w-56">
                          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ws-ink-muted" />
                          <input
                            type="search"
                            value={memberSearch}
                            onChange={(e) => setMemberSearch(e.target.value)}
                            placeholder="Filter members…"
                            className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface pl-8 pr-3 py-1.5 text-xs text-ws-ink-strong"
                          />
                        </div>
                      )}
                    </div>

                    <div className="max-h-[260px] overflow-auto rounded-ws-md border border-ws-border">
                      <table className="w-full text-xs">
                        <thead className="sticky top-0 bg-ws-subtle border-b border-ws-border text-ws-ink-muted">
                          <tr>
                            <th className="px-3 py-2 text-left font-semibold">Contact</th>
                            <th className="px-3 py-2 text-left font-semibold">Email</th>
                            <th className="px-3 py-2 text-left font-semibold">Type</th>
                            <th className="px-3 py-2 text-right font-semibold">Remove</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-ws-border-subtle">
                          {filteredMembers.map((m) => (
                            <tr key={m.id} className="hover:bg-ws-subtle/60">
                              <td className="px-3 py-2 font-medium text-ws-ink-strong">
                                {m.first_name} {m.last_name}
                              </td>
                              <td className="px-3 py-2 text-ws-ink-secondary">{m.email || '—'}</td>
                              <td className="px-3 py-2 capitalize text-ws-ink-muted">{m.type}</td>
                              <td className="px-3 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => removeMember(m.id)}
                                  title="Remove member"
                                  className="rounded-ws-xs p-1 text-ws-ink-muted hover:bg-red-50 hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                          {filteredMembers.length === 0 && (
                            <tr>
                              <td colSpan={4} className="px-3 py-6 text-center text-ws-ink-muted">
                                {memberSearch
                                  ? 'No members match your filter.'
                                  : 'No members in this list yet.'}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              ) : (
                <p className="py-12 text-center text-xs text-ws-ink-muted">
                  Choose a list on the left or create a new one to manage its members.
                </p>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Share list modal */}
      {shareListId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setShareListId(null)}
        >
          <div
            className="rounded-ws-lg border border-ws-border bg-ws-surface shadow-2xl p-6 w-full max-w-md space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ws-ink-strong">Share List</h3>
              <button
                type="button"
                onClick={() => setShareListId(null)}
                className="rounded-ws-xs p-1 text-ws-ink-muted hover:bg-ws-hover cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search team members by name or email…"
              className="w-full rounded-ws-sm border border-ws-border-input bg-ws-surface px-3 py-2 text-xs text-ws-ink-strong focus:outline-none focus:ring-2 focus:ring-ws-primary/20"
            />
            <div className="max-h-[260px] overflow-auto space-y-1">
              {allUsers
                .filter(
                  (u) =>
                    u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
                    u.email.toLowerCase().includes(userSearch.toLowerCase()),
                )
                .map((u) => (
                  <label
                    key={u.id}
                    className="flex items-center gap-3 rounded-ws-sm px-3 py-2 hover:bg-ws-hover cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedShareIds.has(u.id)}
                      onChange={(e) => {
                        setSelectedShareIds((prev) => {
                          const next = new Set(prev)
                          if (e.target.checked) next.add(u.id)
                          else next.delete(u.id)
                          return next
                        })
                      }}
                      className="rounded"
                    />
                    <div>
                      <p className="text-xs font-semibold text-ws-ink-strong">{u.name}</p>
                      <p className="text-[11px] text-ws-ink-muted">{u.email}</p>
                    </div>
                  </label>
                ))}
              {allUsers.length === 0 && (
                <p className="text-xs text-ws-ink-muted text-center py-4">No users found.</p>
              )}
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShareListId(null)}
                className="flex-1 rounded-ws-sm border border-ws-border bg-ws-surface px-4 py-2 text-xs font-semibold text-ws-ink-secondary hover:bg-ws-hover cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingShares}
                onClick={async () => {
                  setSavingShares(true)
                  try {
                    await apiFetch(`/api/contacts/lists/${shareListId}/shares`, {
                      method: 'PUT',
                      body: JSON.stringify({ userIds: Array.from(selectedShareIds) }),
                    })
                    toast.success('List sharing permissions updated.')
                    setShareListId(null)
                  } catch (e: any) {
                    toast.error(e?.message || 'Unable to update sharing permissions.')
                  } finally {
                    setSavingShares(false)
                  }
                }}
                className="flex-1 rounded-ws-sm bg-ws-primary px-4 py-2 text-xs font-semibold text-white hover:bg-ws-primary-hover disabled:opacity-60 cursor-pointer"
              >
                {savingShares ? 'Saving…' : 'Save Sharing'}
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}
