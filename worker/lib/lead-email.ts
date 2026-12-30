import type { D1Database, EmailMessageBuilder } from '@cloudflare/workers-types'
import type { Intake } from './lead-intake'
import { EMAIL_BRAND, workspaceEmailUrl } from './email'
import { resolveListingAgent, type AgentHints } from './listing-agent'
import { resolveLeadAssignment } from './lead-assignment'

export type LeadEmailMode = 'brokerage' | 'listing_agent' | 'custom'
interface RoutingRow { mode: LeadEmailMode; recipients_json: string }
interface LeadListing { tenantId: string; name?: string; address?: string; createdBy?: string; data?: AgentHints & { streetAddress?: string } }
interface LeadEmailContent { name: string; email: string; phone: string; message: string; property: string; listingUrl: string; crmUrl: string; receivedAt: string }

const validEmail = (value: unknown): value is string => typeof value === 'string' && value.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value)
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export async function brokerageLeadEmail(db: D1Database, tenantId: string) {
  if (tenantId === 'tenant_primeamerica') return 'Info@PrimeAmericaNY.com'
  const broker = await db.prepare("SELECT email FROM users WHERE tenant_id=? AND is_active=1 AND role IN ('broker','admin') ORDER BY id LIMIT 1").bind(tenantId).first<{email: string}>()
  return broker && validEmail(broker.email) ? broker.email : null
}

export async function handleLeadEmailRouting(request: Request, db: D1Database, actor: {tenantId: string; userId: string; role: string}, listingId: string, listing: LeadListing | null) {
  const respond = (data: unknown, status = 200) => Response.json(data, {status})
  if (!['broker','admin'].includes(actor.role)) return respond({error: 'Only brokerage management can change lead email routing'}, 403)
  if (!listing || listing.tenantId !== actor.tenantId) return respond({error: 'Listing not found'}, 404)
  if (request.method === 'GET') {
    return respond({success: true, data: await leadDeliverySettings(db, actor.tenantId, listingId, listing)})
  }
  if (request.method !== 'PUT') return respond({error: 'Method not allowed'}, 405)
  const body: {mode?: unknown; recipients?: unknown} | null = await request.json()
  if (!body || !['brokerage','listing_agent','custom'].includes(String(body.mode))) return respond({error: 'Choose a lead email destination'}, 400)
  const mode = body.mode as LeadEmailMode
  if (mode === 'custom' && (!Array.isArray(body.recipients) || body.recipients.length === 0 || body.recipients.length > 10 || !body.recipients.every(value => typeof value === 'string' && validEmail(value.trim())))) return respond({error: 'Enter between 1 and 10 valid email addresses'}, 400)
  const recipients = mode === 'custom' ? [...new Set((body.recipients as string[]).map(value => value.trim().toLowerCase()))] : []
  if (mode === 'listing_agent') {
    const agent = await listingAgentEmail(db, actor.tenantId, listing)
    if (!agent) return respond({error: 'Assign an active listing agent with an email address first'}, 400)
  }
  await db.prepare(`INSERT INTO listing_lead_email_routing(tenant_id,listing_id,mode,recipients_json,updated_by) VALUES(?,?,?,?,?) ON CONFLICT(tenant_id,listing_id) DO UPDATE SET mode=excluded.mode,recipients_json=excluded.recipients_json,updated_by=excluded.updated_by,updated_at=datetime('now')`).bind(actor.tenantId, listingId, mode, JSON.stringify(recipients), actor.userId).run()
  return respond({success: true, data: await leadDeliverySettings(db, actor.tenantId, listingId, listing)})
}

async function listingAgentEmail(db: D1Database, tenantId: string, listing: LeadListing) {
  const { agent } = await resolveListingAgent(db, tenantId, listing.data || {}, listing.createdBy || '')
  return agent && validEmail(agent.email) ? agent.email : null
}

async function leadDeliverySettings(db: D1Database, tenantId: string, listingId: string, listing: LeadListing) {
  const row = await db.prepare('SELECT mode,recipients_json FROM listing_lead_email_routing WHERE tenant_id=? AND listing_id=?').bind(tenantId, listingId).first<RoutingRow>()
  const { agent } = await resolveListingAgent(db, tenantId, listing.data || {}, listing.createdBy || '')
  const assignment = await resolveLeadAssignment(db, tenantId, agent?.id || '')
  const owner = assignment.id ? await db.prepare('SELECT name FROM users WHERE id=? AND tenant_id=?').bind(assignment.id, tenantId).first<{name: string}>() : null
  const brokerageEmail = await brokerageLeadEmail(db, tenantId)
  const agentEmail = agent && validEmail(agent.email) ? agent.email : null
  const mode = row?.mode || 'brokerage'
  const recipients: string[] = JSON.parse(row?.recipients_json || '[]')
  return {mode, recipients, brokerageEmail, listingAgentEmail: agentEmail,
    effectiveRecipients: mode === 'custom' ? recipients : [mode === 'listing_agent' ? agentEmail || brokerageEmail : brokerageEmail].filter((email): email is string => Boolean(email)),
    crmAssignment: {kind: assignment.kind, name: owner?.name || null}}
}

// These statements are committed in the same batch as the intake. Each recipient has independent retry state.
export async function leadEmailStatements(db: D1Database, intake: Intake, listing: LeadListing, baseUrl: string) {
  const route = await db.prepare('SELECT mode,recipients_json FROM listing_lead_email_routing WHERE tenant_id=? AND listing_id=?').bind(intake.tenant_id, intake.listing_id).first<RoutingRow>()
  const mailbox = await brokerageLeadEmail(db, intake.tenant_id)
  const recipients: string[] = route?.mode === 'custom' ? JSON.parse(route.recipients_json) : [route?.mode === 'listing_agent' ? await listingAgentEmail(db, intake.tenant_id, listing) || mailbox : mailbox].filter((email): email is string => Boolean(email))
  // Missing notification configuration must not reject the prospect's saved inquiry.
  if (!recipients.length) return []
  const payload = JSON.parse(intake.payload_json)
  const content: LeadEmailContent = {
    name: `${payload.firstName} ${payload.lastName}`.trim(), email: payload.email, phone: payload.phone || '', message: payload.notes || '',
    property: listing.address || listing.data?.streetAddress || listing.name || 'Property inquiry',
    listingUrl: workspaceEmailUrl(baseUrl, `/inventory/listings/${encodeURIComponent(intake.listing_id)}`),
    crmUrl: workspaceEmailUrl(baseUrl, '/marketing/crm'), receivedAt: payload.occurredAt,
  }
  return [...new Set(recipients.map(email => email.toLowerCase()))].map(recipient => db.prepare(`INSERT OR IGNORE INTO listing_lead_email_jobs(tenant_id,intake_id,recipient,content_json) SELECT tenant_id,id,?,? FROM listing_lead_intakes WHERE tenant_id=? AND id=? AND payload_json=?`).bind(recipient, JSON.stringify(content), intake.tenant_id, intake.id, intake.payload_json))
}

export function renderLeadEmail(content: LeadEmailContent, crmStatus: string) {
  const saved = crmStatus === 'delivered'
  const status = saved ? 'Saved in CRM' : 'CRM delivery needs brokerage review'
  const next = saved ? 'A personal response can make all the difference. Please follow up soon, then log your conversation and next step in the CRM.' : 'Please follow up soon. This inquiry is safely received, but its CRM delivery needs brokerage review before you can update the record.'
  const received = new Date(content.receivedAt).toLocaleString('en-US', {timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short'})
  const rows = [['Name', content.name], ['Email', content.email], ['Phone', content.phone || 'Not provided'], ['Received', `${received} (New York)`]]
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>New property inquiry</title></head><body style="margin:0;background:${EMAIL_BRAND.ivory};font-family:Arial,sans-serif;color:${EMAIL_BRAND.text}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:${EMAIL_BRAND.white};border:1px solid #E8E6E1;border-radius:12px;overflow:hidden"><tr><td style="background:${EMAIL_BRAND.primary};border-bottom:3px solid ${EMAIL_BRAND.gold};padding:28px;color:${EMAIL_BRAND.white}"><div style="font-size:12px;letter-spacing:2px">PRIME AMERICA REAL ESTATE</div><h1 style="font-size:26px;margin:16px 0 4px">Someone is interested.</h1><div style="font-size:16px">${escapeHtml(content.property)}</div></td></tr><tr><td style="padding:28px"><p style="font-size:12px;color:${EMAIL_BRAND.primary};font-weight:bold">${status}</p><h2 style="font-size:20px">Meet ${escapeHtml(content.name)}</h2><table role="presentation" cellpadding="8" cellspacing="0" width="100%" style="background:${EMAIL_BRAND.ivory};border-radius:8px">${rows.map(([label,value]) => `<tr><td style="color:${EMAIL_BRAND.primary};font-size:13px;width:80px">${label}</td><td style="font-size:14px;word-break:break-word">${escapeHtml(value)}</td></tr>`).join('')}</table><h3 style="font-size:14px;margin-top:24px">Their message</h3><p style="line-height:1.6;white-space:pre-wrap">${escapeHtml(content.message)}</p><p style="line-height:1.6;color:${EMAIL_BRAND.text}">${next}</p><p style="margin:28px 0"><a href="${escapeHtml(content.crmUrl)}" style="display:inline-block;background:${EMAIL_BRAND.primary};color:${EMAIL_BRAND.white};padding:14px 20px;border-radius:6px;text-decoration:none;font-weight:bold">${saved ? 'Follow up &amp; update CRM' : 'Open CRM'}</a></p><p><a href="${escapeHtml(content.listingUrl)}" style="color:${EMAIL_BRAND.primary}">View listing</a></p><p style="font-size:12px;color:${EMAIL_BRAND.primary}">Reply to this email to contact the prospect directly. Coordinate with your team so one person takes the lead.</p></td></tr></table></td></tr></table></body></html>`
  return {subject: `New lead: ${content.property.replace(/[\r\n]/g, ' ')} — ${content.name.replace(/[\r\n]/g, ' ')}`, html, text: `New property inquiry: ${content.property}\n\n${rows.map(([label,value]) => `${label}: ${value}`).join('\n')}\n\nMessage:\n${content.message}\n\n${status}\n${next}\n\nOpen CRM: ${content.crmUrl}\nView listing: ${content.listingUrl}\n\nReply to this email to contact the prospect directly.`}
}

export async function deliverLeadEmails(env: {DB: D1Database; EMAIL: {send(message: EmailMessageBuilder): Promise<unknown>}}) {
  await env.DB.prepare("UPDATE listing_lead_email_jobs SET status='failed',error_code='SEND_INTERRUPTED',updated_at=datetime('now') WHERE status='sending' AND attempts>=5 AND next_attempt_at<=datetime('now')").run()
  const jobs = await env.DB.prepare(`SELECT j.*,i.status AS crm_status FROM listing_lead_email_jobs j JOIN listing_lead_intakes i ON i.tenant_id=j.tenant_id AND i.id=j.intake_id WHERE j.status IN ('pending','sending') AND j.attempts<5 AND j.next_attempt_at<=datetime('now') ORDER BY j.created_at LIMIT 20`).all<{tenant_id: string; intake_id: string; recipient: string; content_json: string; crm_status: string}>()
  for (const job of jobs.results || []) {
    const key = [job.tenant_id, job.intake_id, job.recipient]
    const claim = await env.DB.prepare("UPDATE listing_lead_email_jobs SET status='sending',attempts=attempts+1,next_attempt_at=datetime('now','+10 minutes'),updated_at=datetime('now') WHERE tenant_id=? AND intake_id=? AND recipient=? AND status IN ('pending','sending') AND attempts<5 AND next_attempt_at<=datetime('now')").bind(...key).run()
    if (!claim.meta.changes) continue
    try {
      const content: LeadEmailContent = JSON.parse(job.content_json)
      await env.EMAIL.send({to: job.recipient, from: {email: 'noreply@primeamericarealestate.com', name: 'Prime America Real Estate'}, replyTo: content.email, ...renderLeadEmail(content, job.crm_status)})
      await env.DB.prepare("UPDATE listing_lead_email_jobs SET status='sent',error_code=NULL,updated_at=datetime('now') WHERE tenant_id=? AND intake_id=? AND recipient=?").bind(...key).run()
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code).slice(0,100) : 'SEND_FAILED'
      await env.DB.prepare("UPDATE listing_lead_email_jobs SET status=CASE WHEN attempts>=5 THEN 'failed' ELSE 'pending' END,error_code=?,next_attempt_at=datetime('now','+10 minutes'),updated_at=datetime('now') WHERE tenant_id=? AND intake_id=? AND recipient=?").bind(code,...key).run()
    }
  }
}
