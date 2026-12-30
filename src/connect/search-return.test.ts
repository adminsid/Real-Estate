import { describe, expect, it } from 'vitest'
import { searchReturnTarget } from './search-return'

const origin = 'https://search.example.test'
const target = origin + '/?borough=Queens&type=Residential&sort=priceAsc'
const query = (url: string) => '?returnSearch=' + encodeURIComponent(url)

describe('Connect sign-in return to Search', () => {
  it('stays in Connect when a returning client follows an old Search header link', () => {
    expect(searchReturnTarget(query(target), origin, false, 'client')).toBeNull()
  })
  it('preserves the original search after a client completes sign-in on this page', () => {
    expect(searchReturnTarget(query(target), origin, true, 'client')).toBe(target)
  })
  it('does not leave professional access for a client Search return', () => {
    expect(searchReturnTarget(query(target), origin, true, 'agent')).toBeNull()
  })
  it.each([
    'https://attacker.example.test/',
    'https://search.example.test.attacker.example.test/',
    'https://name:password@search.example.test/',
    'javascript:alert(1)',
    '/relative-path',
  ])('rejects an untrusted return destination: %s', (url) => {
    expect(searchReturnTarget(query(url), origin, true, 'client')).toBeNull()
  })
  it('stays in Connect without a return destination or configured Search origin', () => {
    expect(searchReturnTarget('', origin, true, 'client')).toBeNull()
    expect(searchReturnTarget(query(target), null, true, 'client')).toBeNull()
  })
})
