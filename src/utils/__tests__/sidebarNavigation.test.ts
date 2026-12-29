import { describe, expect, it } from 'vitest'
import { sidebarItemActive } from '../sidebarNavigation'

describe('sidebar location matching', () => {
  it('keeps Listings selected on canonical listing detail routes', () => {
    expect(sidebarItemActive('/inventory/listings/listing-a',{id:'mls',path:'/listings'})).toBe(true)
    expect(sidebarItemActive('/listings',{id:'mls',path:'/listings'})).toBe(true)
    expect(sidebarItemActive('/inventory/mls',{id:'mls',path:'/listings'})).toBe(true)
  })
  it('keeps Deals selected on detail routes and separates CMA and TransactionDesk', () => {
    const deals = {id:'deals',path:'/transactions/pipeline'}
    expect(sidebarItemActive('/transactions/deal-a',deals)).toBe(true)
    expect(sidebarItemActive('/transactions/pipeline?search=park',deals)).toBe(true)
    expect(sidebarItemActive('/transactions/cma',deals)).toBe(false)
    expect(sidebarItemActive('/transactions/desk',deals)).toBe(false)
  })
  it('matches nested contact pages without matching unrelated URL prefixes', () => {
    expect(sidebarItemActive('/marketing/crm/contact-a',{id:'crm',path:'/marketing/crm'})).toBe(true)
    expect(sidebarItemActive('/networking',{id:'network',path:'/network'})).toBe(false)
    expect(sidebarItemActive('/operations',{id:'dashboard',path:'/'})).toBe(false)
  })
  it('distinguishes feedback from general settings', () => {
    expect(sidebarItemActive('/settings?tab=pilot',{id:'feedback',path:'/settings?tab=pilot'})).toBe(true)
    expect(sidebarItemActive('/settings?tab=privacy',{id:'feedback',path:'/settings?tab=pilot'})).toBe(false)
    expect(sidebarItemActive('/settings?tab=pilot',{id:'settings',path:'/settings'})).toBe(false)
  })
})
