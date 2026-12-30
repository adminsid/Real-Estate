import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { deviceLink } from '../../domain/contact-links'
import { CRMContactLinks } from './CRMContactLinks'
import { CRMContactsList } from './CRMContactsList'
import { ContactFacts } from './CRMContactDrawer'
import { destination, type Card } from '../directory/model'
import type { Contact } from './crm-types'

const c: Contact = {
  id: 'test',
  first_name: 'Example',
  last_name: 'Contact',
  email: 'buyer+test@example.test',
  phone: '+1 (202) 555-0142',
  type: 'buyer',
  status: 'prospect',
  address: null,
  notes: null,
  tags: [],
  assigned_to: null,
  source: null,
  created_at: '',
  updated_at: '',
}
const render = (contact: Contact) =>
  renderToStaticMarkup(createElement(CRMContactLinks, { contact }))
describe('CRM communication shortcuts', () => {
  it('opens one recipient in each device app, without preparing message content', () => {
    const html = render(c)
    expect(html).toContain('href="tel:+12025550142"')
    expect(html).toContain('href="sms:+12025550142"')
    expect(html).toContain('href="mailto:buyer%2Btest@example.test"')
    expect(html).not.toMatch(/\?body=|\?subject=/)
    for (const label of ['Call', 'Text', 'Email'])
      expect(html).toContain('aria-label="' + label + ' Example Contact"')
  })
  it.each([true, false])(
    'renders the three channels on mobile cards and desktop rows, today=%s',
    (today) => {
      const action = vi.fn()
      const html = renderToStaticMarkup(
        createElement(
          StaticRouter,
          { location: '/' },
          createElement(CRMContactsList, {
            contacts: [c],
            today,
            view: 'all',
            management: true,
            selected: new Set<string>(),
            onSelect: action,
            onSelectAll: action,
            onOpen: action,
            onMore: action,
            onComplete: action,
            onLaunch: action,
          }),
        ),
      )
      for (const prefix of ['sms:', 'tel:', 'mailto:'])
        expect(html.split('href="' + prefix).length - 1).toBe(2)
      expect(html.includes('Complete follow-up for Example')).toBe(today)
      expect(action).not.toHaveBeenCalled()
    },
  )
  it('treats SMS, calling and email restrictions independently and honors them on both surfaces', () => {
    for (const channel of ['sms', 'call', 'email'] as const) {
      const limited = { ...c, restricted: [channel] }
      const card = { ...c, blocked: JSON.stringify([channel]) } as unknown as Card
      for (const key of ['sms', 'call', 'email'] as const) {
        expect(!!deviceLink(limited, key)).toBe(channel !== key)
        expect(deviceLink(limited, key)).toBe(destination(card, key))
      }
    }
    const textOnly = renderToStaticMarkup(
      createElement(ContactFacts, { contact: { ...c, restricted: ['call', 'email'] } }),
    )
    expect(textOnly).toContain('Text only')
    expect(textOnly).toContain('href="sms:')
    expect(textOnly).not.toMatch(/href="(tel|mailto):/)
  })
  it('never offers contact shortcuts on archived, deleted or missing records', () => {
    expect(render({ ...c, is_archived: 1 })).toBe('')
    expect(render({ ...c, is_active: 0 })).toBe('')
    expect(render({ ...c, email: null, phone: null })).toBe('')
    expect(deviceLink({ ...c, deleted_at: '2026-12-01' }, 'sms')).toBe('')
  })
  it('rejects embedded instructions, extra recipients, dial codes, extensions and ambiguous numbers', () => {
    for (const phone of [
      '*123#',
      '123?body=hello',
      '2025550101;2025550102',
      '2025550123 ext 45',
      '123,+456',
      '12',
      '+1234567890123456',
      '1\\2',
    ]) {
      expect(deviceLink({ phone }, 'sms')).toBe('')
      expect(deviceLink({ phone }, 'call')).toBe('')
    }
    for (const email of [
      'a@example.test?bcc=other',
      'a,b@example.test',
      'a;b@example.test',
      'a@example.test\r\nBCC:other',
      ' a@b@example.test',
    ])
      expect(deviceLink({ email }, 'email')).toBe('')
    expect(deviceLink({ phone: '+44 20 7946 0998' }, 'sms')).toBe('sms:+442079460998')
  })
})
