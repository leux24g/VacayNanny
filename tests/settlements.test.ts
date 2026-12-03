import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listLiveSettlements, parseSettlement, settlementMessage, settlementMonitorHealthy } from '../lib/paystack-settlements'

const record = { id: 123, domain: 'live', status: 'success', currency: 'KES', total_amount: 4925, effective_amount: 4925, total_fees: 75, total_processed: 5000, settlement_date: '2026-12-07T00:00:00.000Z' }
const page = (data: unknown[], number: number, count: number, total: number) => Response.json({ status: true, data, meta: { page: number, pageCount: count, total } })

test('settlement records require live mode and exact safe amounts; bank details are discarded', () => {
  const payout = parseSettlement({ ...record, account_number: 'PRIVATE-BANK-NUMBER', bank_name: 'PRIVATE-BANK' })
  assert.equal(JSON.stringify(payout).includes('PRIVATE'), false)
  assert.equal(payout.effective_amount, 4925)
  for (const changes of [{ domain: 'test' }, { total_amount: 49.25 }, { effective_amount: -1 }, { total_fees: '75' }, { id: 0 }, { id: Number.MAX_SAFE_INTEGER + 1 }, { currency: '<html>' }, { status: 'queued' }, { settlement_date: 'invalid' }])
    assert.throws(() => parseSettlement({ ...record, ...changes }))
})

test('the monitor follows all pages of the main account without excluding old pending payouts', async () => {
  const calls: URL[] = []
  const rows = await listLiveSettlements('sk_live_synthetic', async (input, init) => {
    const url = new URL(String(input)); calls.push(url)
    assert.equal(init?.headers && (init.headers as Record<string, string>).Authorization, 'Bearer sk_live_synthetic')
    assert.equal(init?.cache, 'no-store'); assert.ok(init?.signal)
    assert.equal(url.searchParams.get('subaccount'), 'none')
    assert.equal(url.searchParams.has('from'), false)
    return url.searchParams.get('page') === '1'
      ? page([{ ...record, status: 'pending' }], 1, 2, 2)
      : page([{ ...record, id: 456 }], 2, 2, 2)
  })
  assert.deepEqual(rows.map(r => r.id), [123, 456]); assert.equal(calls.length, 2)
  assert.deepEqual(await listLiveSettlements('sk_live_synthetic', async () => page([], 1, 0, 0)), [])
  await assert.rejects(listLiveSettlements('sk_test_synthetic', async () => { throw new Error('must not call') }), /live/)
})

test('provider failures, partial pages, shifting pages and an excessive history fail instead of silently skipping payouts', async () => {
  for (const response of [Response.json({}, { status: 503 }), page([record], 1, 1, 2), page([record], 2, 2, 2), page([], 1, 51, 5100), page([{ ...record, domain: 'test' }], 1, 1, 1)])
    await assert.rejects(listLiveSettlements('sk_live_synthetic', async () => response.clone()))
  await assert.rejects(listLiveSettlements('sk_live_synthetic', async input => page([record], Number(new URL(String(input)).searchParams.get('page')), 2, 2)), /pages changed/)
  await assert.rejects(listLiveSettlements('sk_live_synthetic', async input => {
    if (new URL(String(input)).searchParams.get('page') === '2') throw new Error('interrupted')
    return page([record], 1, 2, 2)
  }), /interrupted/)
})

test('owner notices distinguish the reported payout from a confirmed bank credit', () => {
  const success = settlementMessage(parseSettlement(record), 'owner-id', 'owner@example.test')
  assert.equal(success.ownerRecipientId, 'owner-id')
  assert.match(success.text!, /KES 49\.25/)
  assert.match(success.text!, /Paystack reports payout 123 as successful/)
  assert.match(success.text!, /bank statement/)
  const failed = settlementMessage(parseSettlement({ ...record, status: 'failed' }), 'owner-id', 'owner@example.test')
  assert.match(failed.subject, /failed/); assert.match(failed.text!, /support/)
})

test('monitor health detects a stopped schedule, failed checks and an incomplete baseline', () => {
  const now = Date.now(), monitor = { initialized: true, last_error: null, last_success_at: new Date(now).toISOString(), checked_count: 0 }
  assert.equal(settlementMonitorHealthy(monitor, now), true)
  for (const value of [null, { ...monitor, initialized: false }, { ...monitor, last_error: 'failed' }, { ...monitor, last_success_at: null }, { ...monitor, last_success_at: new Date(now - 46 * 60000).toISOString() }])
    assert.equal(settlementMonitorHealthy(value, now), false)
})
