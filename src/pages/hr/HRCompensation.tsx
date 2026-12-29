import { useState } from 'react'
import { Briefcase, Loader2 } from 'lucide-react'
import { FinancialPlans } from '@/components/transactions/FinancialPlans'
import { AgentAccountCharges } from '@/components/transactions/AgentAccountCharges'
import { apiFetch as api } from '@/utils/api'
import { toast } from '@/lib/feedback'
import type { HRUser } from './hr-types'
export function HRCompensation({
  users,
  initialAgent = '',
}: {
  users: HRUser[]
  initialAgent?: string
}) {
  const [view, setView] = useState<'plans' | 'charges' | 'payments'>('plans')
  const [legacyLoaded, setLegacyLoaded] = useState(false)
  // Commission split config per agent
  interface CommissionSplit {
    agentId: string
    splitType: 'percent' | 'flat'
    agentPercent: number
    flatFeePerDeal: number
  }
  const [commissionSplits, setCommissionSplits] = useState<Record<string, CommissionSplit>>({})
  const [commissionEditAgent, setCommissionEditAgent] = useState<string | null>(null)
  const [splitDraft, setSplitDraft] = useState<Omit<CommissionSplit, 'agentId'>>({
    splitType: 'percent',
    agentPercent: 70,
    flatFeePerDeal: 500,
  })

  // 1099 Generator state
  const [report1099Agent, setReport1099Agent] = useState<string>(initialAgent)
  const [report1099Year, setReport1099Year] = useState<number>(new Date().getFullYear())
  const [report1099Data, setReport1099Data] = useState<any | null>(null)
  const [isGenerating1099, setIsGenerating1099] = useState(false)
  const [ledgerEntryType, setLedgerEntryType] = useState<
    'payment' | 'advance' | 'repayment' | 'chargeback' | 'adjustment'
  >('payment')
  const [ledgerAmount, setLedgerAmount] = useState('')
  const [ledgerPaidAt, setLedgerPaidAt] = useState(new Date().toISOString().slice(0, 10))
  const [ledgerMemo, setLedgerMemo] = useState('')
  const [isSavingLedger, setIsSavingLedger] = useState(false)

  const loadCommissionSplits = async () => {
    try {
      const data = await api('/api/hr/commission-plans')
      const mapped: Record<string, CommissionSplit> = {}
      for (const plan of data.plans || []) {
        mapped[plan.agent_id] = {
          agentId: plan.agent_id,
          splitType: plan.plan_type === 'flat_payout' ? 'flat' : 'percent',
          agentPercent: Number(plan.agent_percent || 0),
          flatFeePerDeal: Number(plan.flat_payout_cents || 0) / 100,
        }
      }
      setCommissionSplits(mapped)
    } catch (e) {
      console.error(e)
    }
  }

  const saveCommissionSplit = async (agentId: string, split: Omit<CommissionSplit, 'agentId'>) => {
    try {
      await api(`/api/hr/commission-plans/${agentId}`, {
        method: 'PUT',
        body: JSON.stringify({
          planType: split.splitType === 'flat' ? 'flat_payout' : 'percentage',
          agentPercent: split.agentPercent,
          flatPayout: split.flatFeePerDeal,
        }),
      })
      await loadCommissionSplits()
      setCommissionEditAgent(null)
      toast.success('Commission plan saved.')
    } catch (e: any) {
      toast.error(e.message || 'Unable to save commission plan')
    }
  }

  const generate1099Report = async () => {
    if (!report1099Agent) return
    setIsGenerating1099(true)
    try {
      const data = await api(
        `/api/hr/1099-report?agent_id=${encodeURIComponent(report1099Agent)}&tax_year=${report1099Year}`
      )
      setReport1099Data(data)
    } catch (e: any) {
      toast.error(e.message || 'Failed to generate report.')
    } finally {
      setIsGenerating1099(false)
    }
  }

  const recordLedgerEntry = async () => {
    if (!report1099Agent || !ledgerAmount || !ledgerPaidAt) return
    setIsSavingLedger(true)
    try {
      await api('/api/hr/commission-ledger', {
        method: 'POST',
        body: JSON.stringify({
          agentId: report1099Agent,
          entryType: ledgerEntryType,
          amount: Number(ledgerAmount),
          paidAt: ledgerPaidAt,
          memo: ledgerMemo,
        }),
      })
      setLedgerAmount('')
      setLedgerMemo('')
      toast.success('Ledger entry recorded.')
      await generate1099Report()
    } catch (e: any) {
      toast.error(e.message || 'Unable to record ledger entry')
    } finally {
      setIsSavingLedger(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="hr-toolbar">
        <label>
          Compensation view
          <select value={view} onChange={(event) => setView(event.target.value as typeof view)}>
            <option value="plans">Plans</option>
            <option value="charges">Charges</option>
            <option value="payments">Payments &amp; reports</option>
          </select>
        </label>
      </div>
      {view === 'plans' && <FinancialPlans users={users} initialAgent={initialAgent} />}
      {view === 'charges' && <AgentAccountCharges users={users} initialAgent={initialAgent} />}
      {view === 'plans' && (
        <details className="hr-legacy">
          <summary
            onClick={() => {
              if (!legacyLoaded) {
                setLegacyLoaded(true)
                void loadCommissionSplits()
              }
            }}
          >
            Legacy commission settings
          </summary>
          {/* Commission Split Config */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-gray-900">Legacy Commission Plans</h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Used only by deals not yet reviewed in Financials. Configure new financial plans
                  above.
                </p>
              </div>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs font-semibold text-gray-400 border-b border-gray-100 text-left bg-gray-50/50">
                  <th className="px-6 py-3">Agent</th>
                  <th className="px-6 py-3">Split Type</th>
                  <th className="px-6 py-3">Agent Share</th>
                  <th className="px-6 py-3">Company Share</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {users.map((u) => {
                  const split = commissionSplits[u.id]
                  const isEditing = commissionEditAgent === u.id
                  return (
                    <tr key={u.id} className="hover:bg-gray-50/30 transition-colors">
                      <td className="px-6 py-4">
                        <p className="font-semibold text-gray-800">{u.name}</p>
                        <p className="text-xs text-gray-400 capitalize">{u.role}</p>
                      </td>
                      <td className="px-6 py-4">
                        {isEditing ? (
                          <select
                            value={splitDraft.splitType}
                            onChange={(e) =>
                              setSplitDraft((prev) => ({
                                ...prev,
                                splitType: e.target.value as 'percent' | 'flat',
                              }))
                            }
                            className="rounded-lg border border-gray-200 px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-brand-navy bg-white"
                          >
                            <option value="percent">% of Commission</option>
                            <option value="flat">Flat Fee per Deal</option>
                          </select>
                        ) : (
                          <span className="text-xs font-medium text-gray-700">
                            {split ? (split.splitType === 'percent' ? '% Split' : 'Flat Fee') : '—'}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {isEditing ? (
                          splitDraft.splitType === 'percent' ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={splitDraft.agentPercent}
                                onChange={(e) =>
                                  setSplitDraft((prev) => ({
                                    ...prev,
                                    agentPercent: Number(e.target.value),
                                  }))
                                }
                                className="w-16 rounded-lg border border-gray-200 px-2 py-1.5 text-sm focus:outline-none"
                              />
                              <span className="text-sm text-gray-500">%</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              <span className="text-sm text-gray-500">$</span>
                              <input
                                type="number"
                                min={0}
                                value={splitDraft.flatFeePerDeal}
                                onChange={(e) =>
                                  setSplitDraft((prev) => ({
                                    ...prev,
                                    flatFeePerDeal: Number(e.target.value),
                                  }))
                                }
                                className="w-24 rounded-lg border border-gray-200 px-2 py-1.5 text-sm focus:outline-none"
                              />
                            </div>
                          )
                        ) : (
                          <span className="text-xs font-medium text-gray-700">
                            {split
                              ? split.splitType === 'percent'
                                ? `${split.agentPercent}%`
                                : `$${split.flatFeePerDeal.toLocaleString()}/deal`
                              : '—'}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-xs font-medium text-gray-500">
                          {split && split.splitType === 'percent'
                            ? `${100 - split.agentPercent}%`
                            : split
                              ? 'Remainder'
                              : '—'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        {isEditing ? (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => saveCommissionSplit(u.id, splitDraft)}
                              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                            >
                              Save
                            </button>
                            <button
                              onClick={() => setCommissionEditAgent(null)}
                              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setCommissionEditAgent(u.id)
                              setSplitDraft(
                                split
                                  ? {
                                      splitType: split.splitType,
                                      agentPercent: split.agentPercent,
                                      flatFeePerDeal: split.flatFeePerDeal,
                                    }
                                  : { splitType: 'percent', agentPercent: 70, flatFeePerDeal: 500 }
                              )
                            }}
                            className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50"
                          >
                            Configure Split
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
                {users.length === 0 && (
                  <tr>
                    <td colSpan={5} className="text-center py-8 text-gray-400 text-sm">
                      No agents found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {view === 'payments' && (
        <>
          {/* Payment and Advance Ledger */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-6">
            <h3 className="font-bold text-gray-900 mb-1">Record Payment or Advance</h3>
            <p className="text-xs text-gray-500 mb-5">
              Closing earns commission. Record cash movement separately so balances and tax-year
              reporting stay accurate.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <label className="text-xs font-semibold text-gray-500 mb-1 block">Agent</label>
                <select
                  value={report1099Agent}
                  onChange={(e) => {
                    setReport1099Agent(e.target.value)
                    setReport1099Data(null)
                  }}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm bg-white"
                >
                  <option value="">Select an agent…</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 mb-1 block">Entry Type</label>
                <select
                  value={ledgerEntryType}
                  onChange={(e) => setLedgerEntryType(e.target.value as typeof ledgerEntryType)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm bg-white"
                >
                  <option value="payment">Payment</option>
                  <option value="advance">Advance</option>
                  <option value="repayment">Advance Repayment</option>
                  <option value="chargeback">Chargeback</option>
                  <option value="adjustment">Adjustment</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 mb-1 block">Amount</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={ledgerAmount}
                  onChange={(e) => setLedgerAmount(e.target.value)}
                  placeholder="$0.00"
                  className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 mb-1 block">
                  Payment Date
                </label>
                <input
                  type="date"
                  value={ledgerPaidAt}
                  onChange={(e) => setLedgerPaidAt(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm"
                />
              </div>
              <button
                onClick={recordLedgerEntry}
                disabled={isSavingLedger || !report1099Agent || !ledgerAmount}
                className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
              >
                {isSavingLedger ? 'Saving…' : 'Post Entry'}
              </button>
            </div>
            <input
              value={ledgerMemo}
              onChange={(e) => setLedgerMemo(e.target.value)}
              placeholder="Memo or payment reference (recommended)"
              className="mt-3 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm"
            />
          </div>

          {/* 1099 Report Generator */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-6">
            <h3 className="font-bold text-gray-900 mb-1">1099-NEC Report Generator</h3>
            <p className="text-xs text-gray-500 mb-5">
              Generate an internal preparation report from posted taxable payments in the selected
              year—not projected or merely earned commission.
            </p>
            <div className="flex flex-wrap gap-3 items-end mb-5">
              <div>
                <label className="text-xs font-semibold text-gray-500 mb-1 block">Agent</label>
                <select
                  value={report1099Agent}
                  onChange={(e) => {
                    setReport1099Agent(e.target.value)
                    setReport1099Data(null)
                  }}
                  className="rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-navy bg-white min-w-[200px]"
                >
                  <option value="">Select an agent…</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 mb-1 block">Tax Year</label>
                <select
                  value={report1099Year}
                  onChange={(e) => {
                    setReport1099Year(Number(e.target.value))
                    setReport1099Data(null)
                  }}
                  className="rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-navy bg-white"
                >
                  {[0, 1, 2, 3].map((i) => {
                    const yr = new Date().getFullYear() - i
                    return (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    )
                  })}
                </select>
              </div>
              <button
                onClick={generate1099Report}
                disabled={isGenerating1099 || !report1099Agent}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-navy text-white text-sm font-semibold hover:bg-brand-navy-light transition-colors disabled:opacity-50"
              >
                {isGenerating1099 ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Generate Report
              </button>
            </div>

            {report1099Data &&
              (() => {
                const agentUser =
                  report1099Data.agent || users.find((u) => u.id === report1099Agent)
                const money = (cents: number) =>
                  (Number(cents || 0) / 100).toLocaleString(undefined, {
                    style: 'currency',
                    currency: 'USD',
                  })
                return (
                  <div
                    className="border border-gray-200 rounded-xl overflow-hidden"
                    id="form-1099-print"
                  >
                    <div className="bg-gray-50 px-6 py-4 border-b border-gray-200 flex items-center justify-between">
                      <div>
                        <p className="font-black text-gray-900 text-lg">
                          1099-NEC Preparation Report
                        </p>
                        <p className="text-xs text-gray-500">
                          Tax Year {report1099Year} · Payment-basis reconciliation
                        </p>
                      </div>
                      <button
                        onClick={() => window.print()}
                        className="flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-100 no-print"
                      >
                        <Briefcase className="h-4 w-4" /> Print / Export
                      </button>
                    </div>
                    <div className="p-6 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <p className="text-xs text-gray-400 font-semibold uppercase">
                            Recipient (Contractor)
                          </p>
                          <p className="font-bold text-gray-900 mt-1">
                            {agentUser?.name || 'Unknown'}
                          </p>
                          <p className="text-sm text-gray-600">{agentUser?.email || ''}</p>
                          <p className="text-sm text-gray-500 capitalize">
                            {agentUser?.role || ''}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-400 font-semibold uppercase">
                            Payer (Company)
                          </p>
                          <p className="font-bold text-gray-900 mt-1">
                            {report1099Data.payer?.legal_name ||
                              report1099Data.payer?.name ||
                              'Not configured'}
                          </p>
                          <p className="text-sm text-gray-600">
                            {report1099Data.payer?.company_address || ''}
                          </p>
                          <p className="text-xs text-gray-500">
                            Tax ID ending{' '}
                            {report1099Data.payer?.tax_id_last_four || 'not configured'}
                          </p>
                        </div>
                      </div>

                      <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-4">
                        <div>
                          <p className="text-xs text-gray-400 uppercase font-semibold">Earned</p>
                          <p className="text-2xl font-black text-gray-900 mt-1">
                            {money(report1099Data.totals.earnedCents)}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-400 uppercase font-semibold">
                            Cash Ledger
                          </p>
                          <p className="text-2xl font-black text-gray-900 mt-1">
                            {money(report1099Data.totals.paidCents)}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-400 uppercase font-semibold">
                            Box 1 Candidate
                          </p>
                          <p className="text-2xl font-black text-emerald-700 mt-1">
                            {money(report1099Data.totals.taxableCents)}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-400 uppercase font-semibold">
                            Filing Threshold
                          </p>
                          <p className="text-2xl font-black text-gray-900 mt-1">
                            {money(report1099Data.thresholdCents)}
                          </p>
                          <p className="text-[10px] font-bold text-gray-500">
                            {report1099Data.filingThresholdMet
                              ? 'Threshold met'
                              : 'Below threshold'}
                          </p>
                        </div>
                      </div>

                      {report1099Data.issues?.length > 0 && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                          <p className="text-xs font-black uppercase text-amber-900">
                            Review required before filing
                          </p>
                          <ul className="mt-2 list-disc pl-5 text-xs text-amber-800">
                            {report1099Data.issues.map((issue: string) => (
                              <li key={issue}>{issue}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {report1099Data.payments.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold text-gray-500 uppercase mb-2">
                            Posted Payment Detail
                          </p>
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="text-gray-400 border-b border-gray-100">
                                <th className="text-left pb-2">Date / Entry</th>
                                <th className="text-left pb-2">Reference</th>
                                <th className="text-right pb-2">Cash Amount</th>
                                <th className="text-right pb-2">Taxable</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                              {report1099Data.payments.map((entry: any) => (
                                <tr key={entry.id}>
                                  <td className="py-2 text-gray-700 font-medium">
                                    {entry.paid_at} · {String(entry.entry_type).replace('_', ' ')}
                                  </td>
                                  <td className="py-2 text-gray-600">
                                    {entry.transaction_name || entry.memo || 'General'}
                                  </td>
                                  <td className="py-2 text-right text-gray-600">
                                    {money(entry.amount_cents)}
                                  </td>
                                  <td className="py-2 text-right font-semibold text-emerald-700">
                                    {money(entry.taxable_amount_cents)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      <p className="text-[10px] text-gray-400 border-t border-gray-100 pt-3">
                        Internal preparation report only—not an official information return. Verify
                        W-9 data, payment classifications, corrections, and current filing
                        instructions with a qualified tax professional before filing.
                      </p>
                    </div>
                  </div>
                )
              })()}
          </div>
        </>
      )}
    </div>
  )
}
