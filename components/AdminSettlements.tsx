import type { SettlementOverview } from '@/lib/settlement-types'

const date = (value: string) => new Date(value).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi' })
const money = (amount: number, currency: string) => `${currency} ${(amount / 100).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default function AdminSettlements({ overview }: { overview: SettlementOverview | null }) {
  const monitor = overview?.monitor
  const stale = overview?.stale !== false
  return (
    <section className="ops-panel" aria-labelledby="settlements-heading">
      <h2 id="settlements-heading">Bank payouts</h2>
      <p className="ops-note">Paystack payouts are checked every 15 minutes. The verified owner receives an email when a payout succeeds or fails. Match successful payouts with your bank statement to confirm receipt.</p>
      {overview?.unavailable || !monitor || stale || monitor.last_error ? (
        <p role="alert" className="payment-notice">Payout monitoring needs review. {monitor?.last_error || 'A recent successful check is not available.'} Check the Paystack dashboard for the latest payout status.</p>
      ) : null}
      {monitor?.last_success_at && <p className="ops-meta">Last successful check: {date(monitor.last_success_at)} EAT · {monitor.checked_count} payouts checked</p>}
      {overview?.records.length === 0 && <p className="ops-note">No bank payouts have been recorded yet. A successful customer payment can appear before its bank payout is created.</p>}
      <div className="ops-stack">
        {overview?.records.map(row => (
          <article className="ops-card" key={row.id}>
            <div className="ops-card-head"><h3>Payout {row.id}</h3><span className="ops-pill">{row.status}</span></div>
            <p>{money(row.effective_amount, row.currency)} · Paystack payout amount</p>
            <p className="ops-meta">Processed: {money(row.total_processed, row.currency)} · Fees: {money(row.total_fees, row.currency)} · Settlement date: {date(row.settlement_date)} EAT</p>
          </article>
        ))}
      </div>
      {(overview?.records.length || 0) >= 100 && <p className="ops-note">Showing the latest 100 payouts. Review your full history in Paystack.</p>}
    </section>
  )
}
