import 'server-only'
import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { CurrentProfile } from './auth'
import { loadAgreementSummary, ownNannyApplication, type AgreementDetails } from './nanny-onboarding'
import { validateOnlineSignature, type OnlineSignatureFields } from './online-agreement-rules'
import { generateOnlineAgreement } from './online-agreement'
import { openWorkflow } from './workflow-secrets'
import { enqueueJob } from './workflow-jobs'

export class OnlineAgreementError extends Error {
  constructor(message: string, public status: number) { super(message) }
}
export async function submitOnlineAgreement(db: SupabaseClient, profile: CurrentProfile, body: Record<string, unknown>) {
  if (!profile.emailConfirmed) throw new OnlineAgreementError('Verify your email before signing.', 401)
  const app = await ownNannyApplication(db, profile)
  if (!app || app.user_id !== profile.id || app.status !== 'approved') throw new OnlineAgreementError('Your own application needs approval before signing.', 409)
  if (app.agreement_reviewed_at) throw new OnlineAgreementError('This agreement has already been reviewed. Contact the team before replacing it.', 409)
  const errors = validateOnlineSignature(body, app.full_name)
  if (errors.length) throw new OnlineAgreementError(errors[0], 400)
  const summary = await loadAgreementSummary(db, app.id)
  if (!summary?.current) throw new OnlineAgreementError('Read and accept the current agreement first.', 409)
  const acceptance = await db.from('nanny_agreement_acceptances').select('details').eq('application_id', app.id).eq('version', summary.version).single()
  if (acceptance.error) throw new Error('Agreement details unavailable')
  const details = openWorkflow<AgreementDetails>(acceptance.data.details)
  const normalize = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase()
  if (normalize(details.fullName) !== normalize(app.full_name) || details.nationalIdNumber !== app.national_id_number || details.email.toLowerCase() !== app.email.toLowerCase())
    throw new OnlineAgreementError('Your application details changed after acceptance. Contact the team to update your agreement before signing.', 409)
  const bytes = await generateOnlineAgreement({ applicationId: app.id, actorId: profile.id, email: profile.email || '', signedAt: new Date().toISOString(), approvedTier: app.estimated_tier, details, signatures: body as OnlineSignatureFields })
  const path = `${app.id}/agreements/submitted-online-${randomUUID()}.pdf`
  await enqueueJob(db, 'application_upload_cleanup', { entries: [{ bucket: 'nanny-documents', path }] }, `agreement-upload-cleanup:${path}`)
  const uploaded = await db.storage.from('nanny-documents').upload(path, bytes, { contentType: 'application/pdf', upsert: false })
  if (uploaded.error) throw new Error('Upload failed')
  const saved = await db.rpc('submit_nanny_signed_agreement', { p_application: app.id, p_actor: profile.id, p_path: path })
  if (saved.error) {
    if (/^(23|P0001|42501)/.test(saved.error.code || '')) await db.storage.from('nanny-documents').remove([path])
    throw new Error('Signature could not be confirmed')
  }

  return path
}
