import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  ListingStatusBadge,
  matchListingStatus,
  matchPropertyType
} from '../MLS'

describe('MLS Inventory Status and Property Type Filters', () => {
  describe('Status Matching', () => {
    it.each(['draft', 'pending_review', 'changes_required'])('keeps an active Inventory listing active while approval is %s', (approval_status) => {
      const listing = { status: 'active', approval_status }

      expect(matchListingStatus(listing, 'active')).toBe(true)
      expect(matchListingStatus(listing, 'draft')).toBe(false)
      expect(renderToStaticMarkup(createElement(ListingStatusBadge, listing))).toContain('>Active</span>')
    })

    it.each([
      ['Pending', 'pending'],
      ['Active Under Contract', 'under_contract'],
      ['Closed', 'sold'],
      ['Expired', 'expired'],
      ['Withdrawn', 'withdrawn'],
    ])('keeps market status %s independent of draft approval', (status, filter) => {
      const listing = { status, approval_status: 'draft' }
      expect(matchListingStatus(listing, filter)).toBe(true)
      expect(matchListingStatus(listing, 'draft')).toBe(false)
    })

    it('correctly separates active and coming_soon listings and excludes drafts and pending/sold', () => {
      const active1 = { status: 'active' }
      const active2 = { status: 'Active' }
      const comingSoon = { status: 'coming_soon' }
      const comingSoonLabel = { status: 'Coming Soon' }
      const draft = { status: 'draft' }
      const pendingApproval = { status: 'pending_approval' }
      const pending = { status: 'pending' }

      expect(matchListingStatus(active1, 'active')).toBe(true)
      expect(matchListingStatus(active2, 'active')).toBe(true)
      expect(matchListingStatus(comingSoon, 'active')).toBe(false)
      expect(matchListingStatus(comingSoonLabel, 'active')).toBe(false)
      expect(matchListingStatus(draft, 'active')).toBe(false)
      expect(matchListingStatus(pendingApproval, 'active')).toBe(false)
      expect(matchListingStatus(pending, 'active')).toBe(false)

      expect(matchListingStatus(comingSoon, 'coming_soon')).toBe(true)
      expect(matchListingStatus(comingSoonLabel, 'coming_soon')).toBe(true)
      expect(matchListingStatus(active1, 'coming_soon')).toBe(false)
      expect(matchListingStatus(draft, 'coming_soon')).toBe(false)
    })

    it('correctly matches drafts and pending review/approval', () => {
      const draft1 = { status: 'draft' }
      const draft2 = { approval_status: 'draft' }
      const pendingApproval = { status: 'pending_approval' }
      const pendingReview = { approval_status: 'pending_review' }
      const live = { status: 'active', approval_status: 'approved' }

      expect(matchListingStatus(draft1, 'draft')).toBe(true)
      expect(matchListingStatus(draft2, 'draft')).toBe(true)
      expect(matchListingStatus(pendingApproval, 'draft')).toBe(true)
      expect(matchListingStatus(pendingReview, 'draft')).toBe(true)
      expect(matchListingStatus(live, 'draft')).toBe(false)
    })

    it('correctly matches under contract including RESO Active Under Contract', () => {
      const reso = { status: 'Active Under Contract' }
      const underContract = { status: 'under_contract' }
      const contingent = { status: 'contingent' }
      const active = { status: 'active' }

      expect(matchListingStatus(reso, 'under_contract')).toBe(true)
      expect(matchListingStatus(underContract, 'under_contract')).toBe(true)
      expect(matchListingStatus(contingent, 'under_contract')).toBe(true)
      expect(matchListingStatus(active, 'under_contract')).toBe(false)
    })

    it('correctly handles closed sales and rentals', () => {
      const soldSale = { status: 'Closed', propertyType: 'Residential' }
      const rentedLease = { status: 'Closed', propertyType: 'Rental' }
      const explicitlySold = { status: 'sold' }
      const explicitlyRented = { status: 'rented' }

      expect(matchListingStatus(soldSale, 'sold')).toBe(true)
      expect(matchListingStatus(soldSale, 'rented')).toBe(false)

      expect(matchListingStatus(rentedLease, 'sold')).toBe(false)
      expect(matchListingStatus(rentedLease, 'rented')).toBe(true)

      expect(matchListingStatus(explicitlySold, 'sold')).toBe(true)
      expect(matchListingStatus(explicitlyRented, 'rented')).toBe(true)
    })

    it('returns true for all / empty status filter', () => {
      expect(matchListingStatus({ status: 'active' }, '')).toBe(true)
      expect(matchListingStatus({ status: 'draft' }, '')).toBe(true)
      expect(matchListingStatus({ status: 'active' }, 'all')).toBe(true)
    })
  })

  describe('Property Type Matching', () => {
    it('correctly filters Single Family without including Condos or Multi-Family', () => {
      const singleFamily = { propertyType: 'Residential', propertySubtype: 'Single Family Residence' }
      const condo = { propertyType: 'Residential', propertySubtype: 'Condominium' }
      const coop = { propertyType: 'Residential', propertySubtype: 'Stock Cooperative' }
      const multiFamily = { propertyType: 'Residential Income', propertySubtype: 'Duplex' }
      const rental = { propertyType: 'Rental', propertySubtype: 'Single Family Residence' }

      expect(matchPropertyType(singleFamily, 'residential')).toBe(true)
      expect(matchPropertyType(condo, 'residential')).toBe(false)
      expect(matchPropertyType(coop, 'residential')).toBe(false)
      expect(matchPropertyType(multiFamily, 'residential')).toBe(false)
      expect(matchPropertyType(rental, 'residential')).toBe(false)
    })

    it('correctly filters Condos and Co-ops', () => {
      const condo = { propertyType: 'Residential', propertySubtype: 'Condominium' }
      const coop = { propertyType: 'Residential', propertySubtype: 'Stock Cooperative' }
      const singleFamily = { propertyType: 'Residential', propertySubtype: 'Single Family Residence' }

      expect(matchPropertyType(condo, 'condo')).toBe(true)
      expect(matchPropertyType(coop, 'condo')).toBe(true)
      expect(matchPropertyType(singleFamily, 'condo')).toBe(false)
    })

    it('correctly filters Multi-Family', () => {
      const resIncome = { propertyType: 'Residential Income', propertySubtype: 'Duplex' }
      const commMulti = { propertyType: 'Commercial Sale', propertySubtype: 'Multi Family' }
      const singleFamily = { propertyType: 'Residential', propertySubtype: 'Single Family Residence' }

      expect(matchPropertyType(resIncome, 'multi-family')).toBe(true)
      expect(matchPropertyType(commMulti, 'multi-family')).toBe(true)
      expect(matchPropertyType(singleFamily, 'multi-family')).toBe(false)
    })

    it('correctly filters Rental and Commercial', () => {
      const rental = { propertyType: 'Rental' }
      const commLease = { propertyType: 'Commercial Lease' }
      const commSale = { propertyType: 'Commercial Sale' }
      const bizOpp = { propertyType: 'Business Opportunity' }
      const land = { propertyType: 'Land' }

      expect(matchPropertyType(rental, 'rental')).toBe(true)
      expect(matchPropertyType(commLease, 'rental')).toBe(true)
      expect(matchPropertyType(commLease, 'commercial')).toBe(true)
      expect(matchPropertyType(commSale, 'commercial')).toBe(true)
      expect(matchPropertyType(bizOpp, 'commercial')).toBe(true)
      expect(matchPropertyType(land, 'land')).toBe(true)
      expect(matchPropertyType(commSale, 'land')).toBe(false)
    })
  })
})
