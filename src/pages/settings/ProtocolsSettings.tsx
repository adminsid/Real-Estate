import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Globe, Loader2, Plus, Save, ShieldCheck, Trash2, Wand2 } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { apiFetch } from '@/utils/api'
import type {
  ActionProtocol,
  ProtocolCategory,
  ProtocolMode,
  ProtocolPreferences,
  ProtocolScope,
} from '@/domain/outreach-protocols'

export function ProtocolsSettings() {
  const { user } = useAuth()
  const isManager = user?.role === 'admin' || user?.role === 'broker'

  const [loading, setLoading] = useState(true)
  const [protocols, setProtocols] = useState<ActionProtocol[]>([])
  const [prefs, setPrefs] = useState<ProtocolPreferences>({
    preferredLlmSlug: 'llm_chatgpt',
    defaultPaceCap: 100,
    defaultCooldownDays: 7,
  })
  const [savingPrefs, setSavingPrefs] = useState(false)
  const [creating, setCreating] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  // New custom protocol form
  const [scope, setScope] = useState<ProtocolScope>('personal')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<ProtocolCategory>('ai_assist')
  const [mode, setMode] = useState<ProtocolMode>('uri_template')
  const [urlTemplate, setUrlTemplate] = useState('https://chatgpt.com/?q={{campaign.prompt|urlencode}}')
  const [clipboardTemplate, setClipboardTemplate] = useState('')
  const [allowedHosts, setAllowedHosts] = useState('chatgpt.com')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await apiFetch('/api/protocols')
      setProtocols(data?.protocols || [])
      if (data?.preferences) setPrefs(data.preferences)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load action protocols')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const savePreferences = async () => {
    setSavingPrefs(true)
    setMessage('')
    setError('')
    try {
      const res = await apiFetch('/api/protocols/preferences', {
        method: 'PUT',
        body: JSON.stringify(prefs),
      })
      if (res?.preferences) setPrefs(res.preferences)
      setMessage('Saved your free browser LLM and outreach pacing defaults.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save preferences')
    } finally {
      setSavingPrefs(false)
    }
  }

  const createProtocol = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreating(true)
    setMessage('')
    setError('')
    try {
      const hosts = allowedHosts
        .split(',')
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean)
      const res = await apiFetch('/api/protocols', {
        method: 'POST',
        body: JSON.stringify({
          scope: isManager ? scope : 'personal',
          name,
          description,
          category,
          mode,
          piiPolicy: category === 'channel' ? 'recipient_only' : 'forbid_client_pii',
          spec: {
            urlTemplate: urlTemplate.trim() || null,
            clipboardTemplate: clipboardTemplate.trim() || null,
            allowedSchemes: ['https'],
            allowedHosts: hosts,
          },
        }),
      })
      if (res?.protocol) {
        setProtocols((prev) => [res.protocol, ...prev])
        setName('')
        setDescription('')
        setClipboardTemplate('')
        setMessage(`Added protocol "${res.protocol.name}".`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to create protocol')
    } finally {
      setCreating(false)
    }
  }

  const deleteProtocol = async (id: string) => {
    setError('')
    try {
      await apiFetch(`/api/protocols/${id}`, { method: 'DELETE' })
      setProtocols((prev) => prev.filter((p) => p.id !== id))
      setMessage('Protocol removed.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to remove protocol')
    }
  }

  const llmOptions = protocols.filter((p) => p.category === 'ai_assist')

  if (loading) {
    return (
      <div className="bg-white rounded-2xl shadow-card border border-gray-100 p-6 flex items-center gap-2 text-sm text-gray-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading action protocols…
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" /> {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
          {error}
        </div>
      )}

      {/* 1. Preferred Free Browser LLM & Pacing Defaults */}
      <section className="bg-white rounded-2xl shadow-card border border-gray-100 p-6 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-bold text-gray-900 flex items-center gap-2">
              <Wand2 className="h-4 w-4 text-indigo-600" /> Free Browser LLM &amp; Outreach Defaults
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Choose which free browser LLM opens from Campaign Studio (no paid Workspace AI needed). Client names, phones, and emails are automatically excluded.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" /> PII-Safe
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Preferred Browser LLM</label>
            <select
              value={prefs.preferredLlmSlug}
              onChange={(e) => setPrefs((p) => ({ ...p, preferredLlmSlug: e.target.value }))}
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm bg-white"
            >
              {llmOptions.map((p) => (
                <option key={p.id} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Daily Pace Warning Cap</label>
            <input
              type="number"
              min={10}
              max={1000}
              value={prefs.defaultPaceCap}
              onChange={(e) => setPrefs((p) => ({ ...p, defaultPaceCap: Number(e.target.value) || 100 }))}
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Default Contact Cooldown (Days)</label>
            <input
              type="number"
              min={0}
              max={90}
              value={prefs.defaultCooldownDays}
              onChange={(e) => setPrefs((p) => ({ ...p, defaultCooldownDays: Number(e.target.value) || 0 }))}
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <button
          type="button"
          disabled={savingPrefs}
          onClick={savePreferences}
          className="inline-flex items-center gap-2 rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light disabled:opacity-60"
        >
          {savingPrefs ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save Preferences
        </button>
      </section>

      {/* 2. Add Custom External Action Protocol */}
      <section className="bg-white rounded-2xl shadow-card border border-gray-100 p-6 space-y-4">
        <h3 className="font-bold text-gray-900 flex items-center gap-2">
          <Plus className="h-4 w-4 text-brand-navy" /> Add External Action Protocol
        </h3>
        <form onSubmit={createProtocol} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Protocol Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Perplexity Market Research or Custom Canva Flyer"
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Scope</label>
            <select
              value={isManager ? scope : 'personal'}
              disabled={!isManager}
              onChange={(e) => setScope(e.target.value as ProtocolScope)}
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm bg-white disabled:bg-gray-50"
            >
              <option value="personal">Personal (Only Me)</option>
              {isManager && <option value="brokerage">Brokerage (All Agents)</option>}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ProtocolCategory)}
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm bg-white"
            >
              <option value="ai_assist">Free Browser LLM (PII Blocked)</option>
              <option value="creative">Creative / Canva (PII Blocked)</option>
              <option value="advertising">Advertising / Social (PII Blocked)</option>
              <option value="research">Research / MLS (PII Blocked)</option>
              <option value="transaction">Transaction Tool</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Handoff Mode</label>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as ProtocolMode)}
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm bg-white"
            >
              <option value="uri_template">URL Query / Deep Link (uri_template)</option>
              <option value="clipboard_open">Copy to Clipboard + Open URL (clipboard_open)</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-gray-600 mb-1">URL Template (HTTPS)</label>
            <input
              required
              value={urlTemplate}
              onChange={(e) => setUrlTemplate(e.target.value)}
              placeholder="https://www.canva.com/design/..."
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Allowed Hosts (comma-separated)</label>
            <input
              required
              value={allowedHosts}
              onChange={(e) => setAllowedHosts(e.target.value)}
              placeholder="canva.com, www.canva.com"
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Short Description</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What this tool handoff does…"
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm"
            />
          </div>
          {mode === 'clipboard_open' && (
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-gray-600 mb-1">Clipboard Payload Template</label>
              <textarea
                rows={2}
                value={clipboardTemplate}
                onChange={(e) => setClipboardTemplate(e.target.value)}
                placeholder="{{campaign.title}} — {{listing.address}} {{listing.price}} {{campaign.link}}"
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs font-mono"
              />
            </div>
          )}
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-navy px-4 py-2 text-xs font-semibold text-white hover:bg-brand-navy-light disabled:opacity-60"
            >
              {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Create Protocol
            </button>
          </div>
        </form>
      </section>

      {/* 3. Active Protocols Table */}
      <section className="bg-white rounded-2xl shadow-card border border-gray-100 p-6 space-y-3">
        <h3 className="font-bold text-gray-900 flex items-center gap-2">
          <Globe className="h-4 w-4 text-brand-navy" /> Active Protocols ({protocols.length})
        </h3>
        <div className="divide-y divide-gray-100">
          {protocols.map((p) => {
            const canDelete = (p.scope === 'personal' && p.ownerUserId === user?.id) || (p.scope === 'brokerage' && isManager)
            return (
              <div key={p.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-gray-900">{p.name}</span>
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-gray-600">
                      {p.scope} · {p.category.replace('_', ' ')} · {p.mode.replace('_', ' ')}
                    </span>
                    {p.piiPolicy === 'forbid_client_pii' && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        No Client PII
                      </span>
                    )}
                  </div>
                  {p.description && <p className="text-xs text-gray-500 mt-0.5">{p.description}</p>}
                  {p.spec.allowedHosts.length > 0 && (
                    <p className="text-[11px] font-mono text-gray-400 mt-0.5">
                      Hosts: {p.spec.allowedHosts.join(', ')}
                    </p>
                  )}
                </div>
                {canDelete && (
                  <button
                    type="button"
                    aria-label={`Delete ${p.name}`}
                    onClick={() => deleteProtocol(p.id)}
                    className="rounded-lg p-1.5 text-gray-400 hover:text-red-600 shrink-0"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
