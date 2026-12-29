import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { parseDirectoryFile } from './directory-import'
import { destination, type Card } from '../components/directory/model'
import { Directory } from '../components/directory/Directory'

describe('Address book intake and presentation', () => {
  it('handles Google quoted cells, labels, extra numbers and continued lines', () => {
    const result = parseDirectoryFile(
      '\uFEFFFirst Name,Last Name,Phone 1 - Value,Phone 2 - Value,E-mail 1 - Value,Address 1 - Formatted,Labels,Notes\r\n"Jo, Jr.",Example,(212) 555-0100,202-555-0101,jo@example.test,"10 Example St,\r\nUnit 1",A ::: B,"A ""quote"""\r\nOther,Example,+1 212 555 0100,,,,,',
    )
    expect(result.status).toEqual(['Ready', 'Review'])
    expect(result.rows[0]).toMatchObject({
      name: 'Jo, Jr. Example',
      address: '10 Example St,\r\nUnit 1',
      extra: '202-555-0101\nA "quote"',
      tags: ['A', 'B'],
    })
  })
  it('handles legacy names, companies, unlabelled and incomplete records', () => {
    const result = parseDirectoryFile(
      'Given Name,Family Name,Organization 1 - Name,Group Membership,Phone 1 - Value\nSample,,,,\n,,Test Inc,* My Contacts ::: Local,\n,,,,1234',
    )
    expect(result.rows[0].name).toBe('Sample')
    expect(result.rows[1]).toMatchObject({ name: 'Test Inc', tags: ['Local'] })
    expect(result.status).toEqual(['Ready', 'Ready', 'Check fields'])
  })
  it('reads folded UTF-8 vCards and labelled Apple phone fields', () => {
    const result = parseDirectoryFile(
      'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Sample Ex\r\n ample\r\nitem1.TEL;TYPE=CELL:tel:+12025550100\r\nADR:;;1 A St;City;NY;00000;US\r\nNOTE:One\\nTwo\r\nEND:VCARD',
    )
    expect(result.format).toBe('vCard')
    expect(result.rows[0]).toMatchObject({
      name: 'Sample Example',
      phone: '+12025550100',
      address: '1 A St, City, NY, 00000, US',
      extra: 'One\nTwo',
    })
  })
  it('rejects ambiguous headers and incomplete files', () => {
    for (const input of [
      'Name,Phone\n"Sample,100',
      'Name,Email\nA,b,c',
      'Unknown,Phone\nA,123',
      'BEGIN:VCARD\nFN:Unknown',
    ])
      expect(() => parseDirectoryFile(input)).toThrow()
  })
  it('respects suppression on each action and denies unsafe email links', () => {
    const c = {
      phone: '+1 (202) 555-0100',
      email: 'a@example.test',
      address: 'Example',
      blocked: '["call","mail"]',
    } as Card
    expect(destination(c, 'call')).toBe('')
    expect(destination(c, 'sms')).toBe('sms:+12025550100')
    expect(destination(c, 'mail')).toBe('')
    expect(destination(c, 'email')).toBe('mailto:a@example.test')
    expect(destination({ ...c, email: 'a@example.test?bcc=other' }, 'email')).toBe('')
    expect(destination({ ...c, archived: 1 }, 'sms')).toBe('')
  })
  it('renders broker controls and guide, hides private books and import for read-only assistants', () => {
    const render = (role: string, write: boolean) =>
      renderToStaticMarkup(
        createElement(Directory, {
          actor: { name: 'Demo', role, export: write, write },
          api: async () => {
            throw Error('Unexpected fetch')
          },
          preview: true,
          openImport: true,
        }),
      )
    const broker = render('broker', true)
    for (const label of [
      'Personal',
      'Brokerage',
      'Prospecting',
      'Guide',
      'Review an import',
      'Assigned agent',
      'New contact',
      'Check sample CSV',
    ])
      expect(broker).toContain(label)
    const helper = render('assistant', false)
    for (const label of [
      'Personal',
      'Review an import',
      'Assigned agent',
      'New contact',
      'Mailing labels',
    ])
      expect(helper).not.toContain(label)
  })
})
