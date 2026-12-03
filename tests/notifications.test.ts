import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { sendEmail, deliverEmail, withNotificationContext } from '../lib/email-delivery'
import { openWorkflow, sealWorkflow } from '../lib/workflow-secrets'
import { sendBookingEmails, notifyBookingEvent } from '../lib/email'
import { processWorkflowJobs } from '../lib/workflow-jobs'
import type { SupabaseClient } from '@supabase/supabase-js'
const originalFetch = globalThis.fetch
const keys = [
  'EMAIL_DELIVERY_MODE',
  'RESEND_API_KEY',
  'NEXT_PUBLIC_SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'NOTIFICATION_ENCRYPTION_KEY',
] as const
const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
after(() => {
  globalThis.fetch = originalFetch
  for (const key of keys) {
    if (previous[key] === undefined) delete process.env[key]
    else process.env[key] = previous[key]
  }
})
test('queued email encrypts private booking links and uses stable recipient deduplication', async () => {
  process.env.EMAIL_DELIVERY_MODE = 'send'
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://notification-fixture.invalid'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-local-key'
  process.env.NOTIFICATION_ENCRYPTION_KEY = 'synthetic-stable-encryption-key'
  const jobs: Array<{
    p_payload: { sealed: Parameters<typeof openWorkflow>[0] }
    p_key: string
  }> = []
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    assert.match(
      url,
      /^https:\/\/notification-fixture\.invalid\/rest\/v1\/rpc\/enqueue_workflow_job/,
    )
    jobs.push(JSON.parse(String(init?.body)))
    return new Response(JSON.stringify('11111111-1111-4111-8111-111111111111'), {
      headers: { 'Content-Type': 'application/json' },
    })
  }
  const message = {
    to: 'family@example.test',
    subject: 'Booking confirmation',
    html: '<p>Private</p>',
    text: 'https://example.test/booking/test?token=PRIVATE_TEST_TOKEN',
  }
  await withNotificationContext('domain-job-one', () => sendEmail(message))
  await withNotificationContext('domain-job-one', () => sendEmail(message))
  assert.equal(jobs[0].p_key, jobs[1].p_key)
  assert.equal(JSON.stringify(jobs[0]).includes('PRIVATE_TEST_TOKEN'), false)
  assert.deepEqual(openWorkflow(jobs[0].p_payload.sealed), message)
  const broken = {
    ...jobs[0].p_payload.sealed,
    data: Buffer.from('tampered').toString('base64'),
  }
  assert.throws(() => openWorkflow(broken))
  assert.notDeepEqual(sealWorkflow(message), sealWorkflow(message))
})
test('provider failures are retryable and repeated sends use the same provider idempotency key', async () => {
  process.env.EMAIL_DELIVERY_MODE = 'send'
  process.env.RESEND_API_KEY = 're_synthetic_never_real'
  const idempotency: string[] = []
  let attempts = 0
  globalThis.fetch = async (input, init) => {
    assert.equal(new URL(String(input)).hostname, 'api.resend.com')
    idempotency.push(new Headers(init?.headers).get('idempotency-key') || '')
    attempts++
    return new Response(
      JSON.stringify(
        attempts === 1
          ? { name: 'application_error', message: 'Synthetic provider failure' }
          : { id: 'synthetic-email-id' },
      ),
      {
        status: attempts === 1 ? 500 : 200,
        headers: { 'Content-Type': 'application/json' },
      },
    )
  }
  const message = {
    to: 'family@example.test',
    subject: 'Synthetic retry',
    html: '<p>Test</p>',
  }
  await assert.rejects(deliverEmail(message, 'stable-job-id'), /did not accept/)
  await deliverEmail(message, 'stable-job-id')
  assert.deepEqual(idempotency, ['stable-job-id', 'stable-job-id'])
})

test('request acknowledgement is sent once and a real proposal has its own distinct update', async () => {
  Object.assign(process.env, { EMAIL_DELIVERY_MODE: 'send', NEXT_PUBLIC_SUPABASE_URL: 'https://notification-fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-local-key', NOTIFICATION_ENCRYPTION_KEY: 'synthetic-stable-encryption-key' })
  const queued = new Map<string, { to: string; subject: string; html: string }>()
  globalThis.fetch = async (input, init) => {
    assert.match(String(input), /^https:\/\/notification-fixture\.invalid\/rest\/v1\/rpc\/enqueue_workflow_job/)
    const request = JSON.parse(String(init?.body))
    if (!queued.has(request.p_key)) queued.set(request.p_key, openWorkflow(request.p_payload.sealed))
    return Response.json('11111111-1111-4111-8111-111111111111')
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    await withNotificationContext('request-fixture', () => sendBookingEmails({ parentName: 'Test Parent', email: 'family@example.test', phone: '0712345678', destination: 'Tigoni', checkIn: '2027-04-10', checkOut: '2027-04-12', childrenAges: '6', tier: 'bronze', message: '' }))
    await withNotificationContext('match-fixture', () => notifyBookingEvent('matched', { parentName: 'Test Parent', parentEmail: 'family@example.test', nannyName: 'Test Nanny', nannyEmail: 'nanny@example.test', destination: 'Tigoni', checkIn: '2027-04-10', checkOut: '2027-04-12', careType: 'standard', status: 'matched' }))
  }
  const family = [...queued.values()].filter(message => message.to === 'family@example.test')
  assert.equal(family.length, 2)
  assert.equal(family.filter(message => /we've received your request/i.test(message.html)).length, 1)
  const proposal = family.find(message => message.subject.startsWith('Your nanny match is ready:'))!
  assert.ok(proposal); assert.match(proposal.subject, /Test Nanny for Tigoni/)
  assert.match(proposal.html, /Review your proposed nanny/)
  assert.doesNotMatch(proposal.html, /request received|we.ve received/i)
  assert.equal([...queued.values()].filter(message => message.to === 'nanny@example.test').length, 1)
})

test('a queued status-only match without a nanny never sends a proposal email', async () => {
  process.env.EMAIL_DELIVERY_MODE = 'send'
  let completed = false
  const db = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === 'claim_workflow_jobs') return { data: [{ id: 'invalid-match-fixture', kind: 'booking_event', lease_token: 'fixture-lease', payload: { event: 'matched', booking: { id: 'fixture-booking', nanny_id: null } } }], error: null }
      assert.equal(name, 'finish_workflow_job'); assert.equal(args.p_error, null); completed = true
      return { data: null, error: null }
    },
    from: () => { throw new Error('An invalid proposal must not load contacts or enqueue email.') },
  } as unknown as SupabaseClient
  const result = await processWorkflowJobs(db, 1)
  assert.equal(result.failed, 0); assert.equal(result.processed, 1); assert.equal(completed, true)
})
