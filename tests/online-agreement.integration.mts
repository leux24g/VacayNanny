import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { PDFDocument } from 'pdf-lib'
import { localCredentials } from '../scripts/local-database.mjs'
import { completeApplication } from './fixtures/application'
import { applicationAcceptance } from '../lib/nanny-onboarding'
import { submitOnlineAgreement } from '../lib/online-agreement-submission'
import { EMPTY_SIGNATURE } from '../lib/online-agreement-rules'
import type { CurrentProfile } from '../lib/auth'

test('online signing uses the approved owner, private storage and the existing review gate', async () => {
  const credentials = await localCredentials()
  const db = createClient(credentials.url, credentials.serviceKey, { auth: { persistSession: false } })
  const anon = createClient(credentials.url, credentials.anonKey, { auth: { persistSession: false } })
  const before = { ...process.env }, id = randomUUID(), paths: string[] = []
  const email = `online-sign-${id}@example.test`
  const created = await db.auth.admin.createUser({ email, email_confirm: true, password: randomUUID() })
  assert.ifError(created.error)
  const userId = created.data.user!.id
  const profile: CurrentProfile = { id: userId, full_name: 'Synthetic Applicant', email, emailConfirmed: true, role: 'nanny', phone: '0712345678', avatar_url: null, created_at: new Date().toISOString() }
  const signatures = { ...EMPTY_SIGNATURE, signerName: 'Synthetic Applicant', witnessName: 'Independent Witness', witnessSignature: 'Independent Witness', signatureConsent: true, witnessConsent: true }
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: credentials.url, SUPABASE_SERVICE_ROLE_KEY: credentials.serviceKey, NOTIFICATION_ENCRYPTION_KEY: 'online-signature-local-only' })
  try {
    const accepted = applicationAcceptance({ ...completeApplication, email })
    const save = await db.rpc('save_complete_application', {
      p_row: { id, user_id: userId, submission_key: randomUUID(), full_name: profile.full_name, email, date_of_birth: '1990-01-01', national_id_number: 'TEST-ID', phone: '712345678', country_code: '+254', languages: [], age_groups: [], services: [], certifications: [], available_days: [], preferred_locations: [], estimated_tier: 'bronze', consent_background: true, consent_terms: true, consent_accuracy: true, agreement_acceptance: accepted },
      p_references: [{ full_name: 'Reference One', sort_order: 1 }, { full_name: 'Reference Two', sort_order: 2 }],
      p_documents: ['photo', 'id_front', 'id_back', 'selfie'].map(kind => ({ kind, storage_path: `nanny-documents/${id}/fixture-${kind}.png` })),
    })
    assert.ifError(save.error)
    await assert.rejects(submitOnlineAgreement(db, profile, signatures), /needs approval/)
    assert.ifError((await db.from('nanny_applications').update({ status: 'approved' }).eq('id', id)).error)
    await assert.rejects(submitOnlineAgreement(db, { ...profile, id: randomUUID(), email: 'another@example.test' }, signatures), /own application/)
    await assert.rejects(submitOnlineAgreement(db, { ...profile, emailConfirmed: false }, signatures), /Verify your email/)
    await assert.rejects(submitOnlineAgreement(db, profile, { ...signatures, witnessConsent: false }), /witness/)
    assert.ifError((await db.from('nanny_applications').update({ national_id_number: 'CHANGED-ID' }).eq('id', id)).error)
    await assert.rejects(submitOnlineAgreement(db, profile, signatures), /details changed/)
    assert.ifError((await db.from('nanny_applications').update({ national_id_number: 'TEST-ID' }).eq('id', id)).error)
    const path = await submitOnlineAgreement(db, profile, signatures)
    paths.push(path)
    const row = await db.from('nanny_applications').select('agreement_submitted_path,agreement_reviewed_at').eq('id', id).single()
    assert.ifError(row.error)
    assert.equal(row.data!.agreement_submitted_path, path)
    assert.equal(row.data!.agreement_reviewed_at, null, 'Signing never grants owner review or activation.')
    const file = await db.storage.from('nanny-documents').download(path)
    assert.ifError(file.error)
    assert.equal((await PDFDocument.load(await file.data!.arrayBuffer())).getPageCount(), 17)
    assert.ok((await anon.storage.from('nanny-documents').download(path)).error)
    const audit = await db.from('workflow_audit').select('actor_id').eq('entity_id', id).eq('action', 'agreement_submitted')
    assert.ifError(audit.error)
    assert.equal(audit.data!.at(-1)!.actor_id, userId)
    const owner = await db.auth.admin.createUser({ email: `online-owner-${id}@example.test`, email_confirm: true, password: randomUUID() })
    assert.ifError(owner.error)
    try {
      assert.ifError((await db.from('nanny_applications').update({ agreement_reviewed_at: new Date().toISOString(), agreement_reviewed_by: owner.data.user!.id }).eq('id', id)).error)
      await assert.rejects(submitOnlineAgreement(db, profile, signatures), /already been reviewed/)
    } finally { await db.from('nanny_applications').update({ agreement_reviewed_by: null }).eq('id', id); await db.auth.admin.deleteUser(owner.data.user!.id) }
  } finally {
    if (paths.length) await db.storage.from('nanny-documents').remove(paths)
    await db.from('ops_tasks').delete().eq('dedupe_key', `agreement-review:${id}`)
    await db.from('workflow_audit').delete().eq('entity_id', id)
    await db.from('nanny_documents').delete().eq('application_id', id)
    await db.from('nanny_references').delete().eq('application_id', id)
    await db.from('nanny_applications').delete().eq('id', id)
    await db.from('workflow_jobs').delete().eq('dedupe_key', `application-received:${id}`)
    for (const path of paths) {
      await db.from('workflow_jobs').delete().eq('dedupe_key', `agreement-upload-cleanup:${path}`)
      await db.from('workflow_jobs').delete().eq('dedupe_key', `agreement-submitted:${path}`)
    }
    await db.auth.admin.deleteUser(userId)
    process.env = before
  }
})
