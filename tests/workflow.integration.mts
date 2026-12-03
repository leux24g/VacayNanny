import { recordTestAcceptance, testAcceptance } from './fixtures/acceptance.mjs'
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { localCredentials } from '../scripts/local-database.mjs'
import { applyBookingMutation, nannyContact } from '../lib/booking-ops'
import { createGuestAccess } from '../lib/guest-access'
import {uploadPublicPhoto} from '../lib/profile-media'

let db: SupabaseClient,
  client: SupabaseClient,
  operator: string,
  family: string,
  nannyUser: string
const users: string[] = [],
  apps: string[] = [],
  nannies: string[] = [],
  books: string[] = [],
  enquiries: string[] = []
const days = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]
const date = (offset: number) =>
  new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10)
const checks = {
  identity: true,
  policeClearance: true,
  references: true,
  interview: true,
  qualifications: true,
}
before(async () => {
  const config = await localCredentials(),
    options = { auth: { persistSession: false, autoRefreshToken: false } }
  db = createClient(config.url, config.serviceKey, options)
  client = createClient(config.url, config.anonKey, options)
  for (const role of ['admin', 'parent', 'nanny'] as const) {
    const email = `workflow-${randomUUID()}@example.test`,
      password = `Test-${randomUUID()}`
    const result = await db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    })
    assert.ifError(result.error)
    const id = result.data!.user!.id
    users.push(id)
    assert.ifError((await db.from('profiles').update({ role }).eq('id', id)).error)
    if (role === 'admin') {operator = id;assert.ifError((await db.rpc('bootstrap_workspace_owner',{p_user:id})).error)}
    if (role === 'parent') {
      family = id
      const login = await client.auth.signInWithPassword({ email, password })
      assert.ifError(login.error)
      const sessionId = JSON.parse(
        Buffer.from(
          login.data.session!.access_token.split('.')[1],
          'base64url',
        ).toString(),
      ).session_id
      assert.ifError(
        (await db.rpc('record_email_otp_session', { p_session: sessionId, p_user: id }))
          .error,
      )
    }
    if (role === 'nanny') nannyUser = id
  }
})
after(async () => {
  if (!db) return
  for (const id of enquiries) await db.from('contact_messages').delete().eq('id', id)
  for (const id of books) {
    await db.from('nanny_payouts').delete().eq('booking_id',id)
    await db.from('workflow_audit').delete().eq('entity_id', id)
    await db.from('ops_tasks').delete().eq('booking_id', id)
    await db.from('bookings').delete().eq('id', id)
  }
  for (const id of nannies) await db.from('nannies').delete().eq('id', id)
  for (const id of apps) {
    await db.from('workflow_audit').delete().eq('entity_id', id)
    await db.from('nanny_applications').delete().eq('id', id)
  }
  await db.from('staff_access').delete().in('user_id',users)
  for (const id of users) {
    await db.from('workflow_audit').delete().eq('actor_id', id)
    await db.auth.admin.deleteUser(id)
  }
})
async function newNanny(userId: string | null = null) {
  const id = randomUUID()
  apps.push(id)
  assert.ifError(
    (
      await db.from('nanny_applications').insert({
        id,
        user_id: userId,
        full_name: 'Workflow Test Nanny',
        email: `nanny-${id}@example.test`,
        status: 'approved',
        agreement_signed_path: 'local/signed.pdf',
        agreement_reviewed_at: new Date().toISOString(),
        agreement_reviewed_by: operator,
        vetting_checks: checks,
        vetting_reviewed_by: operator,
        vetting_reviewed_at: new Date().toISOString(),
      })
    ).error,
  )
  await recordTestAcceptance(db,id,'Workflow Test Nanny')
  const saved = await db
    .from('nannies')
    .insert({
      application_id: id,
      user_id: userId,
      slug: `workflow-${id}`,
      display_name: 'Workflow Test Nanny',
      tier: 'bronze',
      daily_rate_kes: 2200,
      is_active: true,
      available_days: days,
      destinations: ['Diani'],
      age_groups: ['School-age'],
      services: ['Daytime childcare'],
    })
    .select('*')
    .single()
  assert.ifError(saved.error)
  nannies.push(saved.data!.id)
  return saved.data!
}
async function newBooking(nannyId: string | null, needed = '1', offset = 30, tier:string|null=null) {
  const guest = createGuestAccess(),
    id = randomUUID()
  books.push(id)
  const { error } = await db.rpc('save_booking_request', {
    p_row: {
      id,
      parent_id: family,
      parent_name: 'Workflow Test Family',
      email: 'family@example.test',
      destination: 'Diani',
      check_in: date(offset),
      check_out: date(offset + 2),
      children_count: '2',
      tier,
      nannies_needed: needed,
      nanny_id: nannyId,
      status: nannyId ? 'matched' : 'pending',
      nanny_response: nannyId ? 'pending' : null,
      care_type: 'standard',
      total_amount_kes: 4400,
      addon_codes: [],
      payment_status: 'not_required',
      guest_access_token_hash: guest.hash,
    },
    p_notification: { localTest: true },
  })
  assert.ifError(error)
  return id
}
test('a status change cannot propose an unassigned nanny; real assignment and retries queue one match', async () => {
  const id = await newBooking(null)
  await assert.rejects(applyBookingMutation(db, id, { action: 'set_status', status: 'matched' }, { id: operator }), /Assign a nanny before/)
  const pending = await db.from('bookings').select('status,version').eq('id', id).single()
  assert.ifError(pending.error); assert.equal(pending.data!.status, 'pending'); assert.equal(pending.data!.version, 0)
  assert.equal((await db.from('workflow_jobs').select('id').like('dedupe_key', `booking:${id}:%`)).data!.length, 0)
  const nanny = await newNanny()
  await applyBookingMutation(db, id, { action: 'assign', nannyId: nanny.id }, { id: operator })
  await applyBookingMutation(db, id, { action: 'assign', nannyId: nanny.id }, { id: operator })
  const matched = await db.from('bookings').select('status,nanny_id').eq('id', id).single()
  assert.ifError(matched.error); assert.equal(matched.data!.status, 'matched'); assert.equal(matched.data!.nanny_id, nanny.id)
  const events = await db.from('workflow_jobs').select('id,payload').like('dedupe_key', `booking:${id}:%`)
  assert.ifError(events.error); assert.equal(events.data!.length, 1); assert.equal(events.data![0].payload.event, 'matched')
})
test('profile email cannot be forged through the real authenticated Data API', async () => {
  const result = await client
    .from('profiles')
    .update({ email: 'unrelated@example.test' })
    .eq('id', family)
  assert.ok(result.error)
  assert.match(result.error.message, /Identity and role/)
  const rpc = await client.rpc('commit_booking_mutation', {
    p_id: randomUUID(),
    p_version: 0,
    p_action: 'confirm',
    p_updates: {},
    p_actor: family,
    p_verified_email: 'forged@example.test',
    p_guest_hash: null,
  })
  assert.ok(rpc.error)
})
test('concurrent acceptances both succeed and end in one confirmed booking', async () => {
  const nanny = await newNanny(nannyUser),
    id = await newBooking(nanny.id)
  await Promise.all([
    applyBookingMutation(db, id, { action: 'confirm' }, { id: family }),
    applyBookingMutation(db, id, { action: 'accept' }, { id: nannyUser }),
  ])
  const { data } = await db.from('bookings').select('*').eq('id', id).single()
  assert.equal(data!.status, 'confirmed')
  assert.equal(data!.nanny_response, 'accepted')
  assert.ok(data!.parent_confirmed_at)
  const { data: jobs } = await db
    .from('workflow_jobs')
    .select('id')
    .like('dedupe_key', `booking:${id}:%`)
  assert.equal(jobs?.length, 3)
})
test('competing requests for the same nanny cannot reserve overlapping care days', async () => {
  const nanny = await newNanny(),
    base = {
      parent_name: 'Race Test',
      email: 'race@example.test',
      destination: 'Diani',
      check_in: date(45),
      check_out: date(47),
      children_count: '2',
      nannies_needed: '1',
      nanny_id: nanny.id,
      status: 'matched',
      nanny_response: 'pending',
      care_type: 'standard',
      total_amount_kes: 4400,
      payment_status: 'not_required',
    }
  const ids = [randomUUID(), randomUUID()]
  books.push(...ids)
  const results = await Promise.all(
    ids.map((id) =>
      db.rpc('save_booking_request', {
        p_row: { ...base, id, addon_codes: [] },
        p_notification: { localTest: true },
      }),
    ),
  )
  assert.equal(results.filter((r) => !r.error).length, 1)
  assert.equal(results.filter((r) => r.error?.code === '23P01').length, 1)
})
test('rescheduling clears every acceptance and requires a fresh match confirmation', async () => {
  const nanny = await newNanny(),
    id = await newBooking(nanny.id, '1', 55)
  await applyBookingMutation(db, id, { action: 'accept' }, { id: operator })
  await applyBookingMutation(db, id, { action: 'confirm' }, { id: family })
  await applyBookingMutation(
    db,
    id,
    { action: 'reschedule', checkIn: date(60), checkOut: date(62) },
    { id: family },
  )
  const { data } = await db
    .from('bookings')
    .select('status,parent_confirmed_at,nanny_response,booking_assignments(response)')
    .eq('id', id)
    .single()
  assert.equal(data!.status, 'matched')
  assert.equal(data!.parent_confirmed_at, null)
  assert.equal(data!.nanny_response, 'pending')
  assert.equal(data!.booking_assignments[0].response, 'pending')
})
test('every requested nanny must be assigned and accept before confirmation', async () => {
  const first = await newNanny(),
    second = await newNanny(),
    id = await newBooking(first.id, '2', 65)
  await assert.rejects(
    applyBookingMutation(db, id, { action: 'confirm' }, { id: family }),
    /complete care team/,
  )
  await applyBookingMutation(db, id, { action: 'accept' }, { id: operator })
  assert.equal(
    (await db.from('bookings').select('status').eq('id', id).single()).data!.status,
    'matched',
  )
  await applyBookingMutation(
    db,
    id,
    { action: 'assign', slot: 2, nannyId: second.id },
    { id: operator },
  )
  await applyBookingMutation(db, id, { action: 'accept' }, { id: operator })
  const current = (await db.from('bookings').select('version').eq('id', id).single()).data
  assert.ifError(
    (
      await db.rpc('commit_booking_mutation', {
        p_id: id,
        p_version: current!.version,
        p_action: 'accept',
        p_updates: {},
        p_actor: operator,
        p_verified_email: null,
        p_guest_hash: null,
        p_slot: 2,
        p_event: 'nanny_accepted',
      })
    ).error,
  )
  await applyBookingMutation(db, id, { action: 'confirm' }, { id: family })
  const { data } = await db
    .from('bookings')
    .select('status,booking_assignments(response)')
    .eq('id', id)
    .single()
  assert.equal(data!.status, 'confirmed')
  assert.equal(data!.booking_assignments.length, 2)
  const slots = await db
    .from('booking_care_slots')
    .select('nanny_id')
    .eq('booking_id', id)
  assert.equal(new Set(slots.data?.map((s) => s.nanny_id)).size, 2)
})
test('suspension cannot be reversed by profile editing and creates active-placement follow-ups', async () => {
  const nanny = await newNanny(),
    id = await newBooking(nanny.id, '1', 75)
  assert.ifError(
    (
      await db.rpc('moderate_nanny', {
        p_id: nanny.id,
        p_actor: operator,
        p_active: false,
      })
    ).error,
  )
  await db.from('nannies').update({ is_active: true }).eq('id', nanny.id)
  const { data } = await db
    .from('nannies')
    .select('is_active,is_suspended')
    .eq('id', nanny.id)
    .single()
  assert.equal(data!.is_active, false)
  assert.equal(data!.is_suspended, true)
  const tasks = await db
    .from('ops_tasks')
    .select('id')
    .eq('booking_id', id)
    .eq('kind', 'nanny_suspended')
  assert.equal(tasks.data?.length, 1)
})
test('expired proposals release all care reservations and overdue replacement alerts are deduplicated', async () => {
  const nanny = await newNanny(),
    id = await newBooking(nanny.id, '1', 85)
  await db
    .from('bookings')
    .update({ match_expires_at: new Date(Date.now() - 1000).toISOString() })
    .eq('id', id)
  assert.ifError((await db.rpc('run_workflow_automation')).error)
  assert.equal(
    (await db.from('booking_care_slots').select('nanny_id').eq('booking_id', id)).data
      ?.length,
    0,
  )
  await db
    .from('bookings')
    .update({
      status: 'matched',
      replacement_requested_at: new Date(Date.now() - 3 * 3600000).toISOString(),
      replacement_fulfilled_at: null,
    })
    .eq('id', id)
  assert.ifError((await db.rpc('run_workflow_automation')).error)
  assert.ifError((await db.rpc('run_workflow_automation')).error)
  const tasks = await db
    .from('ops_tasks')
    .select('id')
    .eq('booking_id', id)
    .eq('kind', 'replacement_overdue')
  assert.equal(tasks.data?.length, 1)
})
test('an anonymous application can be linked to its verified account without stealing another account application', async () => {
  const applicationId = randomUUID()
  apps.push(applicationId)
  const identity = await db.auth.admin.getUserById(family),
    email = identity.data!.user!.email!
  await db
    .from('nanny_applications')
    .insert({ id: applicationId, full_name: 'Guest applicant', email })
  await recordTestAcceptance(db,applicationId,'Guest applicant')
  assert.ifError(
    (
      await db.rpc('claim_nanny_applications', {
        p_actor: family,
        p_verified_email: email,
      })
    ).error,
  )
  assert.equal(
    (
      await db
        .from('nanny_applications')
        .select('user_id')
        .eq('id', applicationId)
        .single()
    ).data!.user_id,
    family,
  )
  assert.ifError(
    (
      await db.rpc('claim_nanny_applications', {
        p_actor: operator,
        p_verified_email: email,
      })
    ).error,
  )
  assert.equal(
    (
      await db
        .from('nanny_applications')
        .select('user_id')
        .eq('id', applicationId)
        .single()
    ).data!.user_id,
    family,
  )
})
test('specialist quotes require assessment and owner, enforce expiry/version, and freeze accepted scope', async () => {
  const id = randomUUID()
  enquiries.push(id)
  const token = createGuestAccess()
  assert.ifError(
    (
      await db.rpc('save_contact_enquiry', {
        p_row: {
          id,
          name: 'Specialist Test',
          email: 'specialist@example.test',
          subject: 'Specialist care',
          message: 'Please assess a care plan.',
          care_service: 'Professional Nursing Care',
          guest_access_token_hash: token.hash,
        },
        p_notice: null,
      })
    ).error,
  )
  const premature = await db.rpc('update_care_enquiry', {
    p_id: id,
    p_actor: operator,
    p_version: 0,
    p_changes: { care_status: 'quoted' },
    p_notice: { localTest: true },
  })
  assert.ok(premature.error)
  const quote = {
    care_status: 'quoted',
    assigned_to: operator,
    assessment_notes: 'Needs assessed with family privately.',
    provider_details: 'Qualified provider credentials checked by operations.',
    quote_summary: 'Agreed nursing care scope and support schedule.',
    quote_amount_kes: 6000,
    quote_expires_at: new Date(Date.now() + 86400000).toISOString(),
    service_start: date(10),
    service_end: date(11),
  }
  assert.ifError(
    (
      await db.rpc('update_care_enquiry', {
        p_id: id,
        p_actor: operator,
        p_version: 0,
        p_changes: quote,
        p_notice: { localTest: true },
      })
    ).error,
  )
  const forged = await db.rpc('accept_care_quote', {
    p_id: id,
    p_version: 1,
    p_actor: null,
    p_verified_email: null,
    p_guest_hash: 'a'.repeat(64),
  })
  assert.ok(forged.error)
  assert.ifError(
    (
      await db.rpc('accept_care_quote', {
        p_id: id,
        p_version: 1,
        p_actor: null,
        p_verified_email: null,
        p_guest_hash: token.hash,
      })
    ).error,
  )
  assert.ok(
    (
      await db.rpc('update_care_enquiry', {
        p_id: id,
        p_actor: operator,
        p_version: 2,
        p_changes: { care_status: 'fulfilled', quote_amount_kes: 1 },
        p_notice: null,
      })
    ).error,
  )
  assert.ifError(
    (
      await db.rpc('update_care_enquiry', {
        p_id: id,
        p_actor: operator,
        p_version: 2,
        p_changes: { care_status: 'fulfilled' },
        p_notice: null,
      })
    ).error,
  )
})

test('complete application save is atomic and duplicate submission keys do not create duplicates', async () => {
  const id = randomUUID(),
    key = randomUUID()
  apps.push(id)
  const row = {
    id,
    submission_key: key,
    full_name: 'Complete application test',
    working_hours_anytime: true,
    earliest_start: '08:00',
    latest_end: '17:00',
    agreement_acceptance:testAcceptance('Complete application test'),
    date_of_birth: '1990-01-01',
    email: 'complete@example.test',
    languages: ['English'],
    age_groups: ['School-age'],
    services: ['Daytime childcare'],
    certifications: [],
    available_days: days,
    preferred_locations: ['Diani'],
    estimated_tier: 'bronze',
    consent_background: true,
    consent_terms: true,
    consent_accuracy: true,
  }
  const docs = ['photo', 'id_front', 'id_back', 'selfie'].map((kind) => ({
    kind,
    storage_path: `local-tests/${id}/${kind}.jpg`,
  }))
  const refs = [
    { full_name: 'Reference One', sort_order: 1 },
    { full_name: null, sort_order: 2 },
  ]
  assert.ok(
    (
      await db.rpc('save_complete_application', {
        p_row: row,
        p_references: refs,
        p_documents: docs,
      })
    ).error,
  )
  assert.equal(
    (await db.from('nanny_applications').select('id').eq('id', id)).data?.length,
    0,
  )
  assert.equal(
    (await db.from('nanny_references').select('id').eq('application_id', id)).data
      ?.length,
    0,
  )
  refs[1].full_name = 'Reference Two'
  assert.ifError(
    (
      await db.rpc('save_complete_application', {
        p_row: row,
        p_references: refs,
        p_documents: docs,
      })
    ).error,
  )
  const savedHours = await db.from('nanny_applications').select('working_hours_anytime,earliest_start,latest_end').eq('id', id).single()
  assert.ifError(savedHours.error); assert.deepEqual(savedHours.data, { working_hours_anytime: true, earliest_start: null, latest_end: null })
  const duplicateId = randomUUID()
  const duplicate = await db.rpc('save_complete_application', {
    p_row: { ...row, id: duplicateId },
    p_references: refs,
    p_documents: docs,
  })
  assert.ifError(duplicate.error)
  assert.equal(duplicate.data!.id, id)
  assert.equal(
    (await db.from('nanny_applications').select('id').eq('submission_key', key)).data
      ?.length,
    1,
  )
  const premature = await db.rpc('review_nanny_application', {
    p_id: id,
    p_actor: operator,
    p_changes: { status: 'approved' },
  })
  assert.ok(premature.error)
})
test('notification claims use leases and recover from stale workers without losing the job', async (context) => {
  const key = `lease-test:${randomUUID()}`
  // Claim only this run's queue so old jobs cannot consume the batch or be leased.
  const kind = key
  const queued = await db.rpc('enqueue_workflow_job', {
    p_kind: kind,
    p_payload: { summary: 'Synthetic lease recovery test' },
    p_key: key,
  })
  assert.ifError(queued.error)
  context.after(async () => {
    assert.ifError((await db.from('workflow_jobs').delete().eq('id', queued.data)).error)
  })
  const duplicate = await db.rpc('enqueue_workflow_job', {
    p_kind: kind,
    p_payload: { summary: 'Duplicate' },
    p_key: key,
  })
  assert.equal(duplicate.data, queued.data)
  const claims = await Promise.all([
    db.rpc('claim_workflow_jobs', { p_limit: 100, p_kinds: [kind] }),
    db.rpc('claim_workflow_jobs', { p_limit: 100, p_kinds: [kind] }),
  ])
  claims.forEach((r) => assert.ifError(r.error))
  const matching = claims
    .flatMap((result) => result.data)
    .filter((job) => job.id === queued.data)
  assert.equal(matching.length, 1)
  const job = matching[0]
  await db.rpc('finish_workflow_job', {
    p_id: job.id,
    p_lease: randomUUID(),
    p_error: null,
  })
  assert.equal(
    (await db.from('workflow_jobs').select('status').eq('id', job.id).single()).data!
      .status,
    'processing',
  )
  await db
    .from('workflow_jobs')
    .update({ locked_at: new Date(Date.now() - 16 * 60000).toISOString() })
    .eq('id', job.id)
  const reclaimed = await db.rpc('claim_workflow_jobs', { p_limit: 100, p_kinds: [kind] })
  assert.ifError(reclaimed.error)
  const next = reclaimed.data!.find(
    (j: { id: string; lease_token: string }) => j.id === job.id,
  )
  assert.ok(next)
  assert.notEqual(next.lease_token, job.lease_token)
  await db.rpc('finish_workflow_job', {
    p_id: job.id,
    p_lease: job.lease_token,
    p_error: null,
  })
  assert.equal(
    (await db.from('workflow_jobs').select('status').eq('id', job.id).single()).data!
      .status,
    'processing',
  )
  await db.rpc('finish_workflow_job', {
    p_id: job.id,
    p_lease: next.lease_token,
    p_error: 'Synthetic failure',
  })
  const pending = (
    await db.from('workflow_jobs').select('status,available_at').eq('id', job.id).single()
  ).data
  assert.equal(pending!.status, 'pending')
  assert.ok(Date.parse(pending!.available_at) > Date.now())
})

test('abandoned upload cleanup preserves committed documents and runs while email is disabled', async () => {
  const { processWorkflowJobs } = await import('../lib/workflow-jobs')
  const previous = process.env.EMAIL_DELIVERY_MODE
  process.env.EMAIL_DELIVERY_MODE = 'disabled'
  const id = randomUUID()
  apps.push(id)
  const entries = ['kept.pdf', 'orphan.pdf'].map((name) => ({
    bucket: 'nanny-documents',
    path: `local-workflow-cleanup/${id}/${name}`,
  }))
  let jobId: string | undefined
  try {
    assert.ifError(
      (
        await db
          .from('nanny_applications')
          .insert({ id, full_name: 'Cleanup test', email: 'cleanup@example.test' })
      ).error,
    )
    for (const entry of entries)
      assert.ifError(
        (
          await db.storage
            .from(entry.bucket)
            .upload(entry.path, Buffer.from('%PDF-1.4\nLOCAL TEST'), {
              contentType: 'application/pdf',
            })
        ).error,
      )
    assert.ifError(
      (
        await db.from('nanny_documents').insert({
          application_id: id,
          kind: 'id_front',
          storage_path: `${entries[0].bucket}/${entries[0].path}`,
        })
      ).error,
    )
    const queued = await db.rpc('enqueue_workflow_job', {
      p_kind: 'application_upload_cleanup',
      p_payload: { entries },
      p_key: `cleanup-test:${id}`,
    })
    assert.ifError(queued.error)
    jobId = queued.data
    const scheduled = (
      await db.from('workflow_jobs').select('available_at').eq('id', jobId!).single()
    ).data
    assert.ok(Date.parse(scheduled!.available_at) > Date.now() + 2 * 3600000)
    await db
      .from('workflow_jobs')
      .update({ available_at: new Date(Date.now() - 1000).toISOString() })
      .eq('id', jobId!)
    const result = await processWorkflowJobs(db, 100)
    assert.equal(result.disabled, true)
    assert.ok(result.processed >= 1)
    assert.ifError(
      (await db.storage.from(entries[0].bucket).download(entries[0].path)).error,
    )
    assert.ok((await db.storage.from(entries[1].bucket).download(entries[1].path)).error)
  } finally {
    for (const entry of entries) await db.storage.from(entry.bucket).remove([entry.path])
    if (jobId) await db.from('workflow_jobs').delete().eq('id', jobId)
    if (previous === undefined) delete process.env.EMAIL_DELIVERY_MODE
    else process.env.EMAIL_DELIVERY_MODE = previous
  }
})

test('nanny notifications use the canonical Auth address rather than editable profile contact data', async () => {
  const identity = await db.auth.admin.getUserById(nannyUser)
  assert.ifError(identity.error)
  await db
    .from('profiles')
    .update({ email: 'unrelated-contact@example.test' })
    .eq('id', nannyUser)
  const nanny = (await db.from('nannies').select('id').eq('user_id', nannyUser).single())
    .data!
  const contact = await nannyContact(db, nanny.id)
  assert.equal(contact.email, identity.data.user!.email)
})

test('repeated acceptance and unchanged rescheduling do not reset consent or duplicate notifications', async () => {
  const nanny = await newNanny(),
    id = await newBooking(nanny.id, '1', 120)
  await applyBookingMutation(db, id, { action: 'accept' }, { id: operator })
  await applyBookingMutation(db, id, { action: 'confirm' }, { id: family })
  const before = (
    await db.from('bookings').select('version,parent_confirmed_at').eq('id', id).single()
  ).data!
  await applyBookingMutation(db, id, { action: 'accept' }, { id: operator })
  await applyBookingMutation(
    db,
    id,
    { action: 'reschedule', checkIn: date(120), checkOut: date(122) },
    { id: family },
  )
  const after = (
    await db
      .from('bookings')
      .select('version,parent_confirmed_at,status')
      .eq('id', id)
      .single()
  ).data!
  assert.equal(after.version, before.version)
  assert.equal(after.parent_confirmed_at, before.parent_confirmed_at)
  assert.equal(after.status, 'confirmed')
})

test('all tier combinations are enforced by real assignment RPCs, preserve agreed price and block direct category bypasses',async()=>{
 const tiers=['bronze','silver','gold'] as const,carers=[]
 for(const tier of tiers){const n=await newNanny();assert.ifError((await db.from('nannies').update({tier,safeguarding_completed_at:tier==='gold'?new Date().toISOString():null}).eq('id',n.id)).error);carers.push(n)}
 let offset=130
 for(const [rank,carer]of carers.entries())for(const [workRank,work]of tiers.entries()){
  const currentId=await newBooking(null,'1',offset+=3,work),current=(await db.from('bookings').select('*').eq('id',currentId).single()).data!
  assert.equal((await db.rpc('nanny_qualifies_for_work',{p_nanny:carer.id,p_tier:work})).data,rank>=workRank)
  if(rank>=workRank){await applyBookingMutation(db,current.id,{action:'assign',nannyId:carer.id},{id:operator});const saved=await db.from('bookings').select('tier,total_amount_kes').eq('id',current.id).single();assert.equal(saved.data!.tier,work);assert.equal(saved.data!.total_amount_kes,4400)}
  else {const rejected=await db.rpc('commit_booking_mutation',{p_id:current.id,p_version:current.version,p_action:'assign',p_updates:{tier:tiers[rank]},p_actor:operator,p_verified_email:null,p_guest_hash:null,p_nanny:carer.id});assert.ok(rejected.error);assert.equal((await db.from('booking_assignments').select('slot').eq('booking_id',current.id)).data!.length,0)}
 }
 const teamId=await newBooking(carers[2].id,'2',offset+=3,'gold'),team=(await db.from('bookings').select('*').eq('id',teamId).single()).data!
 const lower=await db.rpc('commit_booking_mutation',{p_id:team.id,p_version:team.version,p_action:'assign',p_updates:{},p_actor:operator,p_verified_email:null,p_guest_hash:null,p_slot:2,p_nanny:carers[0].id});assert.ok(lower.error)
 assert.ok((await db.from('booking_assignments').insert({booking_id:team.id,slot:2,nanny_id:carers[1].id})).error,'Direct writes cannot add an underqualified secondary nanny.')
 assert.ok((await db.from('bookings').update({tier:'bronze'}).eq('id',team.id)).error,'Changing category cannot disguise an invalid assignment.')
 await db.from('nannies').update({safeguarding_completed_at:null}).eq('id',carers[2].id)
 assert.equal((await db.rpc('nanny_qualifies_for_work',{p_nanny:carers[2].id,p_tier:'gold'})).data,false)
})

test('JPEG and PNG nanny photos use real Storage, private ownership checks and atomic retired-photo cleanup',async()=>{
 const created=await db.auth.admin.createUser({email:`photo-${randomUUID()}@example.test`,password:randomUUID(),email_confirm:true});assert.ifError(created.error)
 const owner=created.data.user!.id;users.push(owner);assert.ifError((await db.from('profiles').update({role:'nanny'}).eq('id',owner)).error)
 const n=await newNanny(owner),paths:string[]=[]
 try {
  const sources=[new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l6kAAAAASUVORK5CYII=','base64')],'synthetic.png',{type:'image/png'}),new File([Buffer.from([255,216,255,224,0,0,255,217])],'synthetic-transport.jpeg',{type:'image/jpeg'})]
  let previous=''
  for(const [i,file]of sources.entries()){
   const url=await uploadPublicPhoto(db,`live/${n.id}`,file),path=url.split('/nanny-photos/')[1];paths.push(path)
   assert.ok((await db.rpc('update_nanny_photo',{p_nanny:n.id,p_actor:family,p_photo_url:url})).error)
   assert.ok((await client.rpc('update_nanny_photo',{p_nanny:n.id,p_actor:operator,p_photo_url:url})).error)
   const saved=await db.rpc('update_nanny_photo',{p_nanny:n.id,p_actor:i===0?owner:operator,p_photo_url:url});assert.ifError(saved.error);assert.equal(saved.data,url)
   const publicFile=await fetch(url);assert.equal(publicFile.status,200);assert.equal(publicFile.headers.get('content-type'),file.type);assert.deepEqual(Buffer.from(await publicFile.arrayBuffer()),Buffer.from(await file.arrayBuffer()))
   if(previous){const retirement=await db.from('workflow_jobs').select('payload,available_at').eq('kind','public_photo_cleanup').contains('payload',{url:previous});assert.equal(retirement.data!.length,1);assert.ok(Date.parse(retirement.data![0].available_at)>Date.now()+2*3600000)}
   previous=url
  }
  assert.ifError((await db.rpc('update_nanny_photo',{p_nanny:n.id,p_actor:owner,p_photo_url:null})).error)
  assert.equal((await db.from('nannies').select('photo_url').eq('id',n.id).single()).data!.photo_url,null)
  assert.equal((await db.from('workflow_audit').select('id').eq('entity_id',n.id).in('action',['photo_updated','photo_removed'])).data!.length,3)
 }finally{await db.storage.from('nanny-photos').remove(paths);await db.from('workflow_audit').delete().eq('entity_id',n.id);const jobs=await db.from('workflow_jobs').select('id,payload').eq('kind','public_photo_cleanup');const own=(jobs.data||[]).filter(j=>JSON.stringify(j.payload).includes(n.id));if(own.length)await db.from('workflow_jobs').delete().in('id',own.map(j=>j.id))}
})
