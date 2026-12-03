import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { paystackSettings } from './paystack-settings'
import { requestSignal, withWorkerDeadline } from './worker-context'
import { emailSettings } from './email-settings'
import { sealWorkflow } from './workflow-secrets'
import type { StoredEmail } from './email-delivery'
import type { PaystackSettlement, SettlementMonitor, SettlementOverview } from './settlement-types'

const endpoint = 'https://api.paystack.co/settlement'

export function settlementMonitorHealthy(monitor: SettlementMonitor | null, now = Date.now()) {
  return monitor?.initialized === true && !monitor.last_error && Boolean(monitor.last_success_at) &&
    now - Date.parse(monitor.last_success_at!) < 45 * 60000
}

export async function loadSettlementOverview(db: SupabaseClient): Promise<SettlementOverview> {
  const [payouts, monitor] = await Promise.all([
    db.from('paystack_settlements').select('id,status,currency,total_amount,effective_amount,total_fees,total_processed,settlement_date').order('settlement_date', { ascending: false }).limit(100),
    db.from('settlement_monitor').select('initialized,last_success_at,last_error,checked_count').eq('id', 'prod').maybeSingle(),
  ])
  return { records: payouts.data || [], monitor: monitor.data, unavailable: Boolean(payouts.error || monitor.error), stale: !settlementMonitorHealthy(monitor.data) }
}

/** Retain only payout totals; provider bank details never enter our database. */
export function parseSettlement(value: unknown): PaystackSettlement {
  if (!value || typeof value !== 'object') throw new Error('Invalid settlement record.')
  const row = value as Record<string, unknown>
  if (!Number.isSafeInteger(row.id) || Number(row.id) <= 0 || row.domain !== 'live' ||
      !['pending', 'success', 'failed'].includes(String(row.status)) ||
      typeof row.currency !== 'string' || !/^[A-Z]{3}$/.test(row.currency) ||
      typeof row.settlement_date !== 'string' || !Number.isFinite(Date.parse(row.settlement_date)))
    throw new Error('Invalid live settlement record.')
  const amounts = ['total_amount', 'effective_amount', 'total_fees', 'total_processed'] as const
  for (const name of amounts) {
    if (!Number.isSafeInteger(row[name]) || Number(row[name]) < 0)
      throw new Error('Invalid settlement amount.')
  }
  return {
    id: row.id as number, status: row.status as PaystackSettlement['status'], currency: row.currency,
    total_amount: row.total_amount as number, effective_amount: row.effective_amount as number,
    total_fees: row.total_fees as number, total_processed: row.total_processed as number,
    settlement_date: new Date(row.settlement_date).toISOString(),
  }
}

/** Scan every page, including old pending payouts whose status may change later. */
export async function listLiveSettlements(secret: string, fetcher: typeof fetch = fetch) {
  if (!secret.startsWith('sk_live_')) throw new Error('A live Paystack credential is required.')
  const records = new Map<number, PaystackSettlement>()
  for (let page = 1; page <= 50; page++) {
    const url = new URL(endpoint)
    url.search = new URLSearchParams({ subaccount: 'none', perPage: '100', page: String(page) }).toString()
    const response = await fetcher(url, {
      headers: { Authorization: `Bearer ${secret}` }, cache: 'no-store', signal: requestSignal(10000),
    })
    if (!response.ok) throw new Error('Paystack settlement lookup failed.')
    const result = await response.json() as { status?: boolean; data?: unknown[]; meta?: { page?: number; pageCount?: number; total?: number } }
    const meta = result.meta
    if (result.status !== true || !Array.isArray(result.data) || !meta || meta.page !== page ||
        !Number.isSafeInteger(meta.pageCount) || Number(meta.pageCount) < 0 ||
        !Number.isSafeInteger(meta.total) || Number(meta.total) < 0 || Number(meta.pageCount) > 50 ||
        (Number(meta.total) > 0 && Number(meta.pageCount) < page))
      throw new Error('Settlement pagination could not be verified.')
    for (const value of result.data) {
      const record = parseSettlement(value)
      if (records.has(record.id)) throw new Error('Settlement pages changed during the scan; retry required.')
      records.set(record.id, record)
    }
    if (page >= Number(meta.pageCount)) {
      if (records.size !== meta.total) throw new Error('The settlement scan was incomplete.')
      return [...records.values()]
    }
  }
  throw new Error('Settlement history exceeds the scan budget.')
}

export function settlementMessage(record: PaystackSettlement, ownerId: string, email: string): StoredEmail {
  const amount = `${record.currency} ${(record.effective_amount / 100).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const status = record.status === 'success' ? 'successful' : 'failed'
  const text = [
    `Paystack reports payout ${record.id} as ${status}.`,
    `Payout amount: ${amount}.`,
    `Settlement date: ${new Date(record.settlement_date).toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi' })}.`,
    record.status === 'success'
      ? 'This confirms the payout status reported by Paystack. Check the matching credit on your bank statement to confirm receipt.'
      : 'Review this payout in the Paystack dashboard and contact Paystack support if needed.',
    'A payout may include several payments and adjustments. Open Payments in your VacayNanny owner workspace for the recorded totals.',
    'https://www.vacaynanny.net/admin',
  ].join('\n\n')
  return { to: email, ownerRecipientId: ownerId, subject: `VacayNanny: Paystack payout ${record.id} ${status}`, text, html: text.split('\n\n').map(line => `<p>${line}</p>`).join('') }
}

export async function verifiedOwners(db: SupabaseClient) {
  const staff = await db.from('staff_access').select('user_id').eq('is_owner', true).eq('is_active', true)
  if (staff.error) throw new Error('Settlement recipients could not be checked.')
  const recipients: { id: string; email: string }[] = []
  for (const row of staff.data || []) {
    const [identity, profile] = await Promise.all([
      db.auth.admin.getUserById(row.user_id),
      db.from('profiles').select('role').eq('id', row.user_id).single(),
    ])
    if (identity.error || profile.error) throw new Error('Settlement owner identity could not be verified.')
    const user = identity.data.user
    if (profile.data.role === 'admin' && user?.email && user.email_confirmed_at)
      recipients.push({ id: user.id, email: user.email })
  }
  if (!recipients.length) throw new Error('A verified active owner is required for settlement notifications.')
  return recipients
}

export async function monitorSettlements(db: SupabaseClient, fetcher: typeof fetch = fetch) {
  const settings = paystackSettings()
  if (settings.environment !== 'prod') return { skipped: 'test-mode' as const }
  if (!settings.secretKey) throw new Error('Live settlement monitoring is not configured.')
  const lease = crypto.randomUUID()
  const claimed = await db.rpc('claim_settlement_scan', { p_lease: lease })
  if (claimed.error) throw new Error('Settlement monitoring could not be reserved.')
  if (!claimed.data) return { skipped: 'not-due' as const }
  try {
    if (emailSettings().mode !== 'send') throw new Error('Settlement notifications are disabled.')
    const [records, owners] = await withWorkerDeadline(AbortSignal.timeout(35000), () =>
      Promise.all([listLiveSettlements(settings.secretKey!, fetcher), verifiedOwners(db)]))
    const notifications = records.filter(row => row.status !== 'pending').map(row => ({
      id: row.id, status: row.status,
      recipients: owners.map(owner => ({
        owner_id: owner.id,
        sealed: sealWorkflow(settlementMessage(row, owner.id, owner.email)),
      })),
    }))
    const saved = await db.rpc('commit_settlement_scan', { p_lease: lease, p_records: records, p_notifications: notifications })
    if (saved.error) throw new Error('Settlement results could not be recorded.', { cause: saved.error })
    return { checked: records.length, notifications: Number(saved.data) }
  } catch (error) {
    const failure = await db.rpc('fail_settlement_scan', { p_lease: lease })
    if (failure.error) throw new Error('Settlement monitoring failed and its failure could not be recorded.')
    throw new Error('Settlement monitoring failed. The previous successful scan is retained; review the owner Payments workspace.', { cause: error })
  }
}
