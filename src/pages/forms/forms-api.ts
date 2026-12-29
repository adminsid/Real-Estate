import type {
  BrokerageFormRecord,
  BrokerageFormStatus,
  BrokerageFormType,
  BrokerageFormVisibility,
  PublicProposalPayload,
} from '@/domain/brokerage-forms'

async function parseApiJson<T>(res: Response): Promise<T> {
  const payload = (await res.json().catch(() => null)) as
    | { success?: boolean; data?: T; error?: string }
    | null
  if (!res.ok || !payload?.success) {
    throw new Error(payload?.error || `Request failed (${res.status})`)
  }
  return payload.data as T
}

export interface ListFormsResult {
  forms: BrokerageFormRecord[]
  counts: Record<BrokerageFormType, number>
}

export async function listBrokerageForms(params?: {
  type?: BrokerageFormType | ''
  status?: BrokerageFormStatus | ''
  q?: string
}): Promise<ListFormsResult> {
  const qs = new URLSearchParams()
  if (params?.type) qs.set('type', params.type)
  if (params?.status) qs.set('status', params.status)
  if (params?.q?.trim()) qs.set('q', params.q.trim())
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  const res = await fetch(`/api/forms${suffix}`, { credentials: 'include' })
  return parseApiJson<ListFormsResult>(res)
}

export async function getBrokerageForm(id: string): Promise<BrokerageFormRecord> {
  const res = await fetch(`/api/forms/${encodeURIComponent(id)}`, {
    credentials: 'include',
  })
  const data = await parseApiJson<{ form: BrokerageFormRecord }>(res)
  return data.form
}

export interface SaveBrokerageFormPayload {
  form_type?: BrokerageFormType
  title?: string
  status?: BrokerageFormStatus
  slug?: string
  is_published?: boolean
  linked_form_id?: string | null
  linked_deal_id?: string | null
  linked_contact_id?: string | null
  linked_listing_id?: string | null
  visibility?: BrokerageFormVisibility
  data: Record<string, unknown>
}

export async function createBrokerageForm(
  payload: SaveBrokerageFormPayload & { form_type: BrokerageFormType },
): Promise<BrokerageFormRecord> {
  const res = await fetch('/api/forms', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await parseApiJson<{ form: BrokerageFormRecord }>(res)
  return data.form
}

export async function updateBrokerageForm(
  id: string,
  payload: SaveBrokerageFormPayload,
): Promise<BrokerageFormRecord> {
  const res = await fetch(`/api/forms/${encodeURIComponent(id)}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await parseApiJson<{ form: BrokerageFormRecord }>(res)
  return data.form
}

export async function duplicateBrokerageForm(id: string): Promise<BrokerageFormRecord> {
  const res = await fetch(`/api/forms/${encodeURIComponent(id)}/duplicate`, {
    method: 'POST',
    credentials: 'include',
  })
  const data = await parseApiJson<{ form: BrokerageFormRecord }>(res)
  return data.form
}

export async function deleteBrokerageForm(id: string): Promise<void> {
  const res = await fetch(`/api/forms/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  })
  await parseApiJson<{ deleted: boolean }>(res)
}

export async function fetchPublicProposal(slug: string): Promise<PublicProposalPayload> {
  const res = await fetch(`/api/public/proposals/${encodeURIComponent(slug)}`)
  const data = await parseApiJson<{ proposal: PublicProposalPayload }>(res)
  return data.proposal
}

export async function submitPublicProposalResponse(
  slug: string,
  payload: {
    selectedTier: string
    feeStructure?: string
    clientName: string
    clientEmail: string
    clientPhone?: string
    message: string
  },
): Promise<{ id: string; message: string }> {
  const res = await fetch(`/api/public/proposals/${encodeURIComponent(slug)}/respond`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return parseApiJson<{ id: string; message: string }>(res)
}

export interface PrefillContactOption {
  id: string
  name: string
  email?: string
  phone?: string
  address?: string
}

export async function fetchPrefillContacts(): Promise<PrefillContactOption[]> {
  try {
    const res = await fetch('/api/contacts?limit=80', { credentials: 'include' })
    if (!res.ok) return []
    const json = (await res.json().catch(() => null)) as any
    const rows = json?.data?.contacts || json?.contacts || json?.data || []
    if (!Array.isArray(rows)) return []
    return rows
      .map((c: any) => ({
        id: String(c.id || ''),
        name:
          [c.first_name, c.last_name].filter(Boolean).join(' ').trim() ||
          String(c.name || c.full_name || '').trim(),
        email: c.email || undefined,
        phone: c.phone || c.mobile || undefined,
        address: c.address || c.street_address || undefined,
      }))
      .filter((c: PrefillContactOption) => c.id && c.name)
  } catch {
    return []
  }
}

export interface PrefillListingOption {
  id: string
  title: string
  address: string
  price?: number | null
  imageUrl?: string
  units?: string
}

export async function fetchPrefillListings(): Promise<PrefillListingOption[]> {
  try {
    const res = await fetch('/api/listings?directory=1&view=brokerage&status=all&limit=60', {
      credentials: 'include',
    })
    if (!res.ok) return []
    const json = (await res.json().catch(() => null)) as any
    const rows = json?.listings || json?.data?.listings || json?.data || []
    if (!Array.isArray(rows)) return []
    return rows
      .map((l: any) => ({
        id: String(l.id || ''),
        title: String(l.address || l.name || l.title || '').trim(),
        address: String(l.address || l.name || '').trim(),
        price: l.price ? Number(l.price) : null,
        imageUrl: l.heroImage || l.primaryImage || l.imageUrl || (Array.isArray(l.images) ? l.images[0] : undefined),
        units: l.units ? String(l.units) : undefined,
      }))
      .filter((l: PrefillListingOption) => l.id && l.title)
  } catch {
    return []
  }
}
