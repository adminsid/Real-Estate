import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ListingReview } from './ListingReview'
import type { ListingRecord } from './listing-types'

const auth = vi.hoisted(() => ({ user: {id:'agent',role:'salesperson'}, writable:true }))
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user:auth.user,can:()=>auth.writable }) }))
vi.mock('./listing-resource', () => ({ listingRequest:vi.fn() }))

function render(status:string, role='broker', creator='agent', writable=true) {
  auth.user={id:'agent',role};auth.writable=writable
  const listing:ListingRecord={id:'listing',address:'123 Main St',createdBy:creator,approval_status:status,publication_status:'public',editUrl:'https://inventory.example/listings/listing'}
  return renderToStaticMarkup(createElement(ListingReview,{listing,onChanged:()=>{}}))
}

describe('listing review controls',()=>{
  it('shows review actions only while broker review is pending',()=>{
    const pending=render('pending_review')
    expect(pending).toContain('Approve listing')
    expect(pending).toContain('Request changes')
    expect(pending).not.toContain('Send for broker review')
    const approved=render('approved')
    expect(approved).not.toContain('Approve listing')
    expect(approved).not.toContain('Request changes')
    expect(approved).not.toContain('Send for broker review')
  })
  it('allows the creator to submit drafts or requested revisions, without offering broker actions',()=>{
    for(const state of ['draft','changes_required']){
      const creator=render(state,'salesperson')
      expect(creator).toContain('Send for broker review')
      expect(creator).not.toContain('Approve listing')
    }
    expect(render('draft','salesperson','another-creator')).not.toContain('Send for broker review')
    expect(render('pending_review','salesperson')).not.toContain('Approve listing')
    expect(render('pending_review','broker','agent',false)).not.toContain('Approve listing')
  })
})
