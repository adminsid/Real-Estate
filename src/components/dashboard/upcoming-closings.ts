import { normalizeTransactionStatus } from '@/domain/transaction-status'
import { isDateOnly } from '@/domain/reporting-period'
import { getDaysUntilDate } from '@/utils/date'

export function isOpenDashboardDeal(deal: { status?: string }): boolean {
  const status = normalizeTransactionStatus(deal.status)
  return status !== null && status !== 'closed' && status !== 'fallen_through'
}

export function isUpcomingClosing(deal: { status?: string; target_close_date?: string | null }): boolean {
  const date = deal.target_close_date?.slice(0, 10)
  if (!isOpenDashboardDeal(deal) || !isDateOnly(date)) return false
  const days = getDaysUntilDate(date)
  return days !== null && days >= 0 && days <= 14
}
