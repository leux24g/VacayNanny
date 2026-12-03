import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { localCredentials } from '../scripts/local-database.mjs'
import { monitorSettlements } from '../lib/paystack-settlements'
import { openWorkflow } from '../lib/workflow-secrets'
import { canDeliverOwnerEmail } from '../lib/workflow-jobs'
import { POST } from '../app/api/cron/settlements/route'

test('live payout scans are atomic, private, recoverable and queue one owner notice per status', async () => {
  const c = await localCredentials(), before = { ...process.env }
  const db = createClient(c.url, c.serviceKey, { auth: { persistSession: false } })
  const anon = createClient(c.url, c.anonKey, { auth: { persistSession: false } })
  const users: string[] = [], clients: SupabaseClient[] = []
  const payoutId = 800000000 + Math.floor(Math.random() * 10000000)
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: c.url, SUPABASE_SERVICE_ROLE_KEY: c.serviceKey,
    NOTIFICATION_ENCRYPTION_KEY: 'settlement-test-private-key', PAYSTACK_MODE: 'prod',
    PROD_PAYSTACK_SECRET_KEY: 'sk_live_synthetic', EMAIL_DELIVERY_MODE: 'send',
    EMAIL_PROVIDER: 'smtp', SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'test@example.test', SMTP_PASSWORD: 'synthetic',
    CRON_SECRET: randomUUID(),
  })
  const record = { id: payoutId, domain: 'live', status: 'pending', currency: 'KES', total_amount: 4925, effective_amount: 4925, total_fees: 75, total_processed: 5000, settlement_date: '2026-12-07T00:00:00Z' }
  const provider = (rows: unknown[]): typeof fetch => async () => Response.json({ status: true, data: rows, meta: { page: 1, pageCount: rows.length ? 1 : 0, total: rows.length } })
  const due = async () => { assert.ifError((await db.from('settlement_monitor').update({ next_check_at: '1970-01-01T00:00:00Z' }).eq('id', 'prod')).error) }
  const jobs = async () => {
    const rows = await db.from('workflow_jobs').select('*').like('dedupe_key', `settlement:prod:${payoutId}:%`)
    assert.ifError(rows.error); return rows.data!
  }
  try {
    for (const role of ['owner', 'staff']) {
      const email = `settlement-${role}-${randomUUID()}@example.test`, password = randomUUID()
      const user = await db.auth.admin.createUser({ email, password, email_confirm: true }); assert.ifError(user.error)
      const id = user.data.user!.id; users.push(id)
      assert.ifError((await db.from('profiles').update({ role: 'admin' }).eq('id', id)).error)
      const client = createClient(c.url, c.anonKey, { auth: { persistSession: false } })
      const login = await client.auth.signInWithPassword({ email, password }); assert.ifError(login.error)
      const claims = JSON.parse(Buffer.from(login.data.session!.access_token.split('.')[1], 'base64url').toString())
      assert.ifError((await db.rpc('record_email_otp_session', { p_session: claims.session_id, p_user: id })).error)
      clients.push(client)
      if (role === 'owner') assert.ifError((await db.rpc('bootstrap_workspace_owner', { p_user: id })).error)
    }
    assert.ifError((await db.from('settlement_monitor').update({ initialized: false, lease_token: null, lease_until: null }).eq('id', 'prod')).error)
    await due()
    const lease = randomUUID()
    const claims = await Promise.all([db.rpc('claim_settlement_scan', { p_lease: lease }), db.rpc('claim_settlement_scan', { p_lease: lease })])
    claims.forEach(result => assert.ifError(result.error)); assert.equal(claims.filter(result => result.data === true).length, 1)
    assert.ok((await db.rpc('commit_settlement_scan', { p_lease: randomUUID(), p_records: [], p_notifications: [] })).error)
    assert.ifError((await db.from('settlement_monitor').update({ lease_until: '1970-01-01T00:00:00Z' }).eq('id', 'prod')).error)
    assert.deepEqual(await monitorSettlements(db, provider([record])), { checked: 1, notifications: 0 })
    assert.equal((await jobs()).length, 0, 'The first complete scan establishes a quiet baseline.')
    assert.deepEqual(await monitorSettlements(db, provider([{ ...record, status: 'success' }])), { skipped: 'not-due' })
    assert.ok((await anon.from('paystack_settlements').select('*')).error)
    assert.deepEqual((await clients[1].from('paystack_settlements').select('*')).data, [])
    assert.equal((await clients[0].from('paystack_settlements').select('id').eq('id', payoutId)).data?.length, 1)
    assert.ok((await clients[0].from('paystack_settlements').update({ status: 'success' }).eq('id', payoutId)).error)
    for (const client of [anon, ...clients]) {
      assert.ok((await client.rpc('claim_settlement_scan', { p_lease: randomUUID() })).error)
      assert.ok((await client.rpc('commit_settlement_scan', { p_lease: lease, p_records: [], p_notifications: [] })).error)
      assert.ok((await client.rpc('fail_settlement_scan', { p_lease: lease })).error)
    }
    await due()
    const rollbackLease = randomUUID(); assert.equal((await db.rpc('claim_settlement_scan', { p_lease: rollbackLease })).data, true)
    assert.ok((await db.rpc('commit_settlement_scan', { p_lease: rollbackLease, p_records: [{ ...record, status: 'success' }], p_notifications: [] })).error)
    assert.equal((await db.from('paystack_settlements').select('status').eq('id', payoutId).single()).data!.status, 'pending')
    assert.ifError((await db.rpc('fail_settlement_scan', { p_lease: rollbackLease })).error)
    await due()
    assert.deepEqual(await monitorSettlements(db, provider([{ ...record, status: 'success' }])), { checked: 1, notifications: 1 })
    const notices = await jobs(); assert.equal(notices.length, 1)
    const email = openWorkflow<{ ownerRecipientId: string; text: string; to: string }>(notices[0].payload.sealed)
    assert.equal(email.ownerRecipientId, users[0]); assert.match(email.text, /KES 49\.25/)
    assert.equal(await canDeliverOwnerEmail(db, users[0], email.to), true)
    assert.equal(await canDeliverOwnerEmail(db, users[1], email.to), false)
    assert.equal(JSON.stringify(notices[0].payload).includes(email.to), false, 'Recipient and financial content remain encrypted in the retry queue.')
    await due(); await monitorSettlements(db, provider([{ ...record, status: 'success' }])); assert.equal((await jobs()).length, 1)
    const successfulAt = (await db.from('settlement_monitor').select('last_success_at').eq('id', 'prod').single()).data!.last_success_at
    await due(); await assert.rejects(monitorSettlements(db, async () => Response.json({}, { status: 503 })), /previous successful scan/)
    const failed = (await db.from('settlement_monitor').select('*').eq('id', 'prod').single()).data!
    assert.equal(failed.last_success_at, successfulAt); assert.ok(failed.last_error); assert.equal(failed.lease_token, null)
    await due(); await monitorSettlements(db, provider([{ ...record, status: 'failed' }])); assert.equal((await jobs()).length, 2)
    await due(); await monitorSettlements(db, provider([{ ...record, status: 'success' }])); assert.equal((await jobs()).length, 2, 'A repeated status never creates another email job.')
    // Change the trusted account address after queuing. No financial email may go
    // to the previous address, even if the durable queue is processed much later.
    assert.ifError((await db.auth.admin.updateUserById(users[0], { email: `changed-${randomUUID()}@example.test`, email_confirm: true })).error)
    assert.equal(await canDeliverOwnerEmail(db, users[0], email.to), false)
    assert.equal((await POST(new Request('https://example.test/api/cron/settlements'))).status, 401)
    process.env.PAYSTACK_MODE = 'uat'
    const skipped = await POST(new Request('https://example.test/api/cron/settlements', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }))
    assert.equal(skipped.status, 200); assert.equal((await skipped.json()).skipped, 'test-mode')
  } finally {
    const notices = await jobs()
    if (notices.length) { await db.from('ops_tasks').delete().in('dedupe_key', notices.map(job => `notification:${job.id}`)); await db.from('workflow_audit').delete().in('entity_id', notices.map(job => job.id)); await db.from('workflow_jobs').delete().in('id', notices.map(job => job.id)) }
    await db.from('paystack_settlements').delete().eq('id', payoutId)
    await db.from('settlement_monitor').update({ initialized: false, lease_token: null, lease_until: null, next_check_at: new Date().toISOString(), last_success_at: null, last_error: null, checked_count: 0 }).eq('id', 'prod')
    await db.from('staff_access').delete().in('user_id', users)
    await db.from('workflow_audit').delete().in('actor_id', users)
    for (const id of users) await db.auth.admin.deleteUser(id)
    process.env = before
  }
})
