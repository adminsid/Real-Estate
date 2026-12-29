import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import type { PublicProposalPayload } from '@/domain/brokerage-forms'
import { fetchPublicProposal, submitPublicProposalResponse } from './forms-api'
import { ProposalPresentation } from './ProposalPresentation'

export function PublicProposalPage() {
  const { slug } = useParams<{ slug: string }>()
  const [proposal, setProposal] = useState<PublicProposalPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!slug) {
      setError('Proposal link is incomplete.')
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    fetchPublicProposal(slug)
      .then((data) => {
        if (!active) return
        setProposal(data)
        document.title = `Prime America Property Management — ${data.buildingName}`
      })
      .catch((err) => {
        if (!active) return
        setError(err?.message || 'This proposal is unavailable or no longer published.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [slug])

  if (loading) {
    return (
      <div className="min-h-screen bg-[#061121] flex items-center justify-center">
        <div className="h-10 w-10 border-4 border-[#C5A059]/30 border-t-[#C5A059] rounded-full animate-spin" />
      </div>
    )
  }

  if (error || !proposal) {
    return (
      <div className="min-h-screen bg-[#061121] flex items-center justify-center px-6 text-center text-white">
        <div className="max-w-md space-y-4">
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-[#C5A059]">
            Prime America Property Management
          </div>
          <h1 className="font-serif text-3xl font-medium">Proposal Unavailable</h1>
          <p className="text-sm text-white/70">
            {error || 'This proposal link may have expired or been unpublished.'}
          </p>
          <a
            href="https://primeamericapropertymanagement.com"
            className="inline-block border border-[#C5A059] px-5 py-2.5 text-xs font-semibold uppercase tracking-widest text-[#C5A059] hover:bg-[#C5A059] hover:text-[#061121] transition-colors"
          >
            Visit Prime America Property Management
          </a>
        </div>
      </div>
    )
  }

  return (
    <ProposalPresentation
      proposal={proposal}
      onSubmitResponse={(payload) => submitPublicProposalResponse(proposal.slug, payload)}
    />
  )
}
