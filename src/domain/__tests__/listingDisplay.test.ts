import { describe, expect, it } from 'vitest'
import { formatListingStatus, getListingStreet } from '../listingDisplay'

describe('listing street display', () => {
  it.each([
    ['123 Main St', '4B', '123 Main St #4B'],
    ['123 Main St, Brooklyn, NY, USA', '4B', '123 Main St #4B'],
    ['123 Main St #4B', '4B', '123 Main St #4B'],
    ['123 Main St Apt 4B, Brooklyn, NY', '#4B', '123 Main St Apt 4B'],
    ['123 Main St Unit 4-B', '4B', '123 Main St Unit 4-B'],
    ['123 Main St #14B', '4B', '123 Main St #14B #4B'],
    ['123 Main St', 'Apt 4B', '123 Main St #4B'],
    ['123 Main St', '', '123 Main St'],
    ['123 Main St', null, '123 Main St'],
    ['123 Main St', '   ', '123 Main St'],
  ])('formats %s with unit %s', (address, unitNumber, expected) => {
    expect(getListingStreet({ address, unitNumber, city: 'Brooklyn', state: 'NY' })).toBe(expected)
  })
})

describe('public listing status display', () => {
  it.each([
    ['active', 'Active'], ['under_contract', 'Under Contract'],
    ['active_under_contract', 'Active Under Contract'], ['coming_soon', 'Coming Soon'],
    ['pending', 'Pending'], ['closed', 'Closed'], ['sold', 'Sold'], ['rented', 'Rented'],
    ['expired', 'Expired'], ['withdrawn', 'Withdrawn'], ['canceled', 'Canceled'],
    ['hold', 'Hold'], ['Active Under Contract', 'Active Under Contract'],
    [undefined, 'Status unavailable'],
  ])('formats %s', (status, expected) => {
    expect(formatListingStatus(status)).toBe(expected)
  })
})
