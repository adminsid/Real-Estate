import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { TransactionDealOutline } from './TransactionDealOutline'

const state = vi.hoisted(() => ({
  printClientDetails: { buyer: false, seller: false },
  dateFormat: undefined as import('@/utils/workspace-date-time').WorkspaceDateFormat | undefined,
  outline: {} as Record<string, unknown>,
  parties: [] as Record<string, unknown>[],
}))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ branding: { dateFormat: state.dateFormat } }) }))
vi.mock('./TransactionContext', () => ({
  useTransactionDetail: () => ({
    printClientDetails: state.printClientDetails,
    data: {
      transaction: { name: 'Test deal', parties_involved: JSON.stringify(state.outline) },
      parties: state.parties,
    },
  }),
}))

beforeEach(() => {
  state.dateFormat = undefined
  state.printClientDetails = { buyer: false, seller: false }
})

function sellerNames(outline: Record<string, unknown>, parties: Record<string, unknown>[] = []) {
  state.outline = outline
  state.parties = parties
  const html = renderToStaticMarkup(createElement(TransactionDealOutline))
  return html.match(/Seller\(s\):<\/span> ([\s\S]*?)<\/p>/)?.[1]
}

describe('printed deal outline sellers', () => {
  it.each(['', null, undefined])(
    'prints the seller once when the contact has last_name %s',
    (last_name) => {
      expect(
        sellerNames({ sellerName: 'Example Seller' }, [
          { role: 'seller', first_name: 'Example Seller', last_name },
        ])
      ).toBe('Example Seller')
    }
  )

  it('deduplicates additional sellers and normalized names', () => {
    expect(
      sellerNames({
        sellerName: 'Example Seller',
        additionalSellers: [{ name: ' example  SELLER ' }],
      })
    ).toBe('Example Seller')
  })

  it('matches normalized email and preserves the edited name', () => {
    expect(
      sellerNames({ sellerName: 'Edited Seller', sellerEmail: ' Seller@Example.com ' }, [
        {
          role: 'seller',
          first_name: 'Original',
          last_name: 'Seller',
          email: 'seller@example.com',
        },
      ])
    ).toBe('Edited Seller')
  })

  it('keeps distinct sellers with no email and ignores other roles', () => {
    expect(
      sellerNames({ sellerName: 'First Seller', additionalSellers: [{ name: 'Second Seller' }] }, [
        { role: 'seller', first_name: 'Third', last_name: 'Seller' },
        { role: 'buyer', first_name: 'Example', last_name: 'Buyer' },
      ])
    ).toBe('First Seller, Second Seller, Third Seller')
  })
})

describe('confidential client print details', () => {
  it('omits contact details from every buyer and seller source by default while keeping their names', () => {
    state.outline = {
      buyerName: 'Example Buyer',
      buyerEmail: 'private-buyer@example.test',
      buyerPhone: '9170000001',
      buyerAddress: 'Private Buyer Street',
      sellerName: 'Example Seller',
      sellerEmail: 'private-seller@example.test',
      sellerPhone: '9170000002',
      sellerAddress: 'Private Seller Street',
      additionalBuyers: [
        {
          name: 'Second Buyer',
          email: 'second-buyer@example.test',
          phone: '9170000003',
          address: 'Second Buyer Street',
        },
      ],
    }
    state.parties = [
      {
        role: 'seller',
        first_name: 'Linked',
        last_name: 'Seller',
        email: 'linked-seller@example.test',
        phone: '9170000004',
        address: 'Linked Seller Street',
      },
    ]
    const html = renderToStaticMarkup(createElement(TransactionDealOutline))
    for (const secret of [
      'private-buyer@example.test',
      '9170000001',
      'Private Buyer Street',
      'private-seller@example.test',
      '9170000002',
      'Private Seller Street',
      'second-buyer@example.test',
      '9170000003',
      'Second Buyer Street',
      'linked-seller@example.test',
      '9170000004',
      'Linked Seller Street',
    ])
      expect(html).not.toContain(secret)
    expect(html).toContain('Example Buyer')
    expect(html).toContain('Example Seller')
    expect(html).toContain('Linked Seller')
  })
})

it('includes only the requested side in printed DOM without altering the stored snapshot', () => {
  state.outline = {
    buyerName: 'Buyer',
    buyerEmail: 'buyer-private@example.test',
    sellerName: 'Seller',
    sellerEmail: 'seller-private@example.test',
  }
  state.parties = []
  const original = JSON.stringify(state.outline)
  state.printClientDetails = { buyer: true, seller: false }
  const html = renderToStaticMarkup(createElement(TransactionDealOutline))
  expect(html).toContain('buyer-private@example.test')
  expect(html).not.toContain('seller-private@example.test')
  expect(JSON.stringify(state.outline)).toBe(original)
})

it.each([
  { buyer: false, seller: false },
  { buyer: true, seller: false },
  { buyer: false, seller: true },
])('protects the additional-parties addendum with side options %j', (options) => {
  state.outline = {
    buyerName: 'Buyer One',
    buyerEmail: 'buyer-one@example.test',
    sellerName: 'Seller One',
    sellerEmail: 'seller-one@example.test',
    additionalBuyers: [
      {
        name: 'Buyer Two',
        email: 'buyer-two@example.test',
        phone: '9174440001',
        address: 'Buyer Two Private Address',
      },
      {
        name: 'Buyer Three',
        email: 'buyer-three@example.test',
        phone: '9174440002',
        address: 'Buyer Three Private Address',
      },
    ],
    additionalSellers: [
      {
        name: 'Seller Two',
        email: 'seller-two@example.test',
        phone: '9175550001',
        address: 'Seller Two Private Address',
      },
      {
        name: 'Seller Three',
        email: 'seller-three@example.test',
        phone: '9175550002',
        address: 'Seller Three Private Address',
      },
    ],
  }
  state.parties = []
  state.printClientDetails = options
  const html = renderToStaticMarkup(createElement(TransactionDealOutline))
  expect(html).toContain('ADDITIONAL PARTIES ADDENDUM')
  expect(html).toContain('Buyer Three')
  expect(html).toContain('Seller Three')
  for (const side of ['buyer', 'seller'] as const) {
    for (const value of side === 'buyer'
      ? ['buyer-two@example.test', '9174440001', 'Buyer Two Private Address']
      : ['seller-two@example.test', '9175550001', 'Seller Two Private Address']) {
      if (options[side]) expect(html).toContain(value)
      else expect(html).not.toContain(value)
    }
  }
})


it('prints all deal outline dates in the workspace date format', () => {
  state.dateFormat = 'MM-DD-YYYY'
  state.outline = {
    date: '2026-11-20',
    mortgageContingencyDate: '2026-12-05',
    targetClosingDate: '2027-01-12',
  }
  const html = renderToStaticMarkup(createElement(TransactionDealOutline))
  expect(html).toContain('11-20-2026')
  expect(html).toContain('12-05-2026')
  expect(html).toContain('01-12-2027')
})
