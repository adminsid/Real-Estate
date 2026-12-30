import { useState } from 'react'
import { ListingDialog } from './ListingDialog'
import type { ListingRecord } from './listing-types'
export function ListingCalculator({
  listing,
  onClose,
}: {
  listing: ListingRecord
  onClose: () => void
}) {
  const [down, setDown] = useState(''),
    [rate, setRate] = useState(''),
    [years, setYears] = useState('30'),
    [taxes, setTaxes] = useState(''),
    [charges, setCharges] = useState('')
  const principal = Number(listing.price) * (1 - Number(down) / 100),
    monthlyRate = Number(rate) / 1200,
    months = Number(years) * 12
  const valid =
    !!listing.price &&
    down !== '' &&
    Number(down) >= 0 &&
    Number(down) <= 100 &&
    rate !== '' &&
    Number(rate) >= 0 &&
    Number(years) > 0
  const payment = valid
    ? (monthlyRate
        ? (principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months))
        : principal / months) +
      Number(taxes || 0) / 12 +
      Number(charges || 0)
    : null
  return (
    <ListingDialog title="Payment calculator" onClose={onClose}>
      <div className="listing-form">
        <p className="listing-secondary">
          Enter your assumptions. This estimate is not a financing offer and does not include
          insurance or other costs.
        </p>
        <label>
          Down payment (%)
          <input
            type="number"
            min="0"
            max="100"
            value={down}
            onChange={(event) => setDown(event.target.value)}
          />
        </label>
        <label>
          Annual interest rate (%)
          <input
            type="number"
            min="0"
            step="0.01"
            value={rate}
            onChange={(event) => setRate(event.target.value)}
          />
        </label>
        <label>
          Term (years)
          <select value={years} onChange={(event) => setYears(event.target.value)}>
            <option value="30">30</option>
            <option value="20">20</option>
            <option value="15">15</option>
          </select>
        </label>
        <label>
          Annual taxes
          <input
            type="number"
            min="0"
            value={taxes}
            onChange={(event) => setTaxes(event.target.value)}
          />
        </label>
        <label>
          Monthly association or maintenance charges
          <input
            type="number"
            min="0"
            value={charges}
            onChange={(event) => setCharges(event.target.value)}
          />
        </label>
        {payment !== null && Number.isFinite(payment) && (
          <p className="listing-calculated" role="status">
            Estimated monthly payment:{' '}
            {payment.toLocaleString('en-US', {
              style: 'currency',
              currency: 'USD',
              maximumFractionDigits: 0,
            })}
          </p>
        )}
      </div>
    </ListingDialog>
  )
}
