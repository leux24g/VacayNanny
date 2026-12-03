import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { EMPTY_DRAFT, parseNannyDraft } from '../lib/application-draft'
import { EMPTY_SIGNATURE, validateOnlineSignature } from '../lib/online-agreement-rules'
import { generateOnlineAgreement } from '../lib/online-agreement'
import { NANNY_AGREEMENT_VERSION } from '../lib/nanny-agreement-rules'

const signatures = { ...EMPTY_SIGNATURE, signerName: 'Synthetic Applicant', witnessName: 'Independent Witness', witnessSignature: 'Independent Witness', signatureConsent: true, witnessConsent: true }
test('draft parsing restores every section and keeps visited steps accessible after going back', () => {
  const saved = { ...EMPTY_DRAFT, firstName: 'Synthetic', lastName: 'Applicant', step: 0, maxStep: 3, idNumber: 'TEST-ID', kraPin: 'TEST-KRA', languages: ['English'], bio: 'Saved childcare biography', expYears: '5', ref1Name: 'Reference One', ref2Name: 'Reference Two', availDays: ['Monday'], agreement: { ...EMPTY_DRAFT.agreement, payoutMethod: 'mpesa', payoutAccountNumber: '0712345678', agreementAccepted: true }, signature: signatures }
  assert.deepEqual(parseNannyDraft(JSON.stringify(saved)), saved)
  const changedVersion = parseNannyDraft(JSON.stringify({ ...saved, agreement: { ...saved.agreement, agreementVersion: 'old' }, signature: { ...signatures, agreementVersion: 'old' } }))
  assert.equal(changedVersion.agreement.agreementAccepted, false)
  assert.equal(changedVersion.signature.signatureConsent, false)
  assert.equal(changedVersion.idNumber, saved.idNumber)
  assert.equal(parseNannyDraft('{bad-json').step, 0)
  assert.equal(parseNannyDraft(JSON.stringify({ step: 100 })).step, 3)
  assert.equal('password' in parseNannyDraft(JSON.stringify({ password: 'never-save-me' })), false)
})
test('online signatures require explicit intent, matching names, current version and an independent witness', () => {
  assert.deepEqual(validateOnlineSignature(signatures, 'Synthetic Applicant'), [])
  for (const change of [{ signatureConsent: 'true' }, { witnessConsent: false }, { signerName: 'Other Person' }, { witnessName: 'Synthetic Applicant', witnessSignature: 'Synthetic Applicant' }, { witnessSignature: 'Another Witness' }, { agreementVersion: 'old' }])
    assert.ok(validateOnlineSignature({ ...signatures, ...change }, 'Synthetic Applicant').length)
})
test('completed PDF retains every original agreement page and appends filled signature evidence', async () => {
  const bytes = await generateOnlineAgreement({ applicationId: '11111111-1111-4111-8111-111111111111', actorId: '22222222-2222-4222-8222-222222222222', email: 'applicant@example.test', signedAt: '2026-12-03T09:30:00Z', approvedTier: 'gold', signatures, details: { fullName: 'Synthetic Applicant', nationalIdNumber: 'TEST-ID', email: 'applicant@example.test', phone: '+254712345678', payoutMethod: 'mpesa', payoutAccountName: 'Synthetic Applicant', payoutAccountNumber: '+254712345678', payoutBankName: '' } })
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-')
  assert.ok(bytes.length < 4 * 1024 * 1024)
  const pdf = await PDFDocument.load(bytes)
  assert.equal(pdf.getPageCount(), 17)
  assert.equal(pdf.getTitle(), 'VacayNanny completed nanny agreement')
  assert.equal(signatures.agreementVersion, NANNY_AGREEMENT_VERSION)
})
