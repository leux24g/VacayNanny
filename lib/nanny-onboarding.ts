import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { NANNY_AGREEMENT_SHA256, NANNY_AGREEMENT_VERSION } from './nanny-agreement-rules'
import { openWorkflow, sealWorkflow } from './workflow-secrets'
import type { CurrentProfile } from './auth'
import type { NannyApplication } from './types'
import { createHash } from 'node:crypto'
import {AGREEMENT_TEMPLATES} from './agreement-templates'

export type AgreementAcceptance = {
  id?: string
  document_path?: string | null
  generated_at?: string | null
  application_id: string
  version: string
  document_sha256: string
  signer_name: string
  accepted_at: string
}
export type AgreementDetails = {
  fullName: string; nationalIdNumber: string; email: string; phone: string
  payoutMethod: string; payoutAccountName: string; payoutAccountNumber: string; payoutBankName: string
}
export type AgreementSummary = AgreementAcceptance & {
  current: boolean
  payout: { method: string; accountName: string; bankName: string; maskedNumber: string }
}

export function applicationAcceptance(body: Record<string, unknown>) {
  const text = (key: string) => String(body[key] || '').trim()
  const details: AgreementDetails = {
    fullName: text('fullName'), nationalIdNumber: text('nationalIdNumber'), email: text('email').toLowerCase(), phone: text('countryCode') + text('phone'),
    payoutMethod: text('payoutMethod'), payoutAccountName: text('payoutAccountName'), payoutAccountNumber: text('payoutAccountNumber').replace(/[\s-]/g, ''), payoutBankName: text('payoutBankName'),
  }
  return {
    consent_accepted: body.agreementAccepted === true,
    version: NANNY_AGREEMENT_VERSION, document_sha256: NANNY_AGREEMENT_SHA256,
    signer_name: details.fullName,
    details_sha256: createHash('sha256').update(JSON.stringify(details)).digest('hex'),
    details: sealWorkflow(details),
  }
}

export async function acceptedSignupApplication(db: SupabaseClient, email: string): Promise<string | null> {
  const { data, error } = await db.rpc('nanny_signup_application', { p_email: email })
  if (error) throw new Error('Nanny onboarding verification is temporarily unavailable.')
  return typeof data === 'string' ? data : null
}

export async function loadAgreementSummary(db: SupabaseClient, applicationId: string): Promise<AgreementSummary | null> {
  const latest = await db.from('nanny_agreement_records').select('*').eq('application_id', applicationId).order('accepted_at', { ascending: false }).limit(1).maybeSingle()
  if (latest.error) throw new Error('Agreement acceptance could not be loaded. Please refresh.')
  const legacy = !latest.data ? await db.from('nanny_agreement_acceptances').select('*').eq('application_id', applicationId).order('accepted_at', { ascending: false }).limit(1).maybeSingle() : null
  const data = latest.data || legacy?.data, error = legacy?.error
  if (error) throw new Error('Agreement acceptance could not be loaded. Please refresh.')
  if (!data) return null
  const current = latest.data ? await db.rpc('nanny_agreement_is_current',{p_application:applicationId}) : null
  if(current?.error)throw new Error('Current agreement could not be checked.')
  const details = openWorkflow<AgreementDetails>(data.details)
  return {
    id: data.id, document_path: data.document_path, generated_at: data.generated_at,
    application_id: data.application_id, version: data.version, document_sha256: data.document_sha256,
    signer_name: data.signer_name, accepted_at: data.accepted_at,
    current: current?.data === true && AGREEMENT_TEMPLATES[data.version]?.sha256 === data.document_sha256,
    payout: {
      method: details.payoutMethod, accountName: details.payoutAccountName,
      bankName: details.payoutBankName, maskedNumber: '•••• ' + details.payoutAccountNumber.slice(-4),
    },
  }
}

export async function ownNannyApplication(db: SupabaseClient, profile: CurrentProfile, id?: string): Promise<NannyApplication | null> {
  let owned = db.from('nanny_applications').select('*').eq('user_id', profile.id)
  if (id) owned = owned.eq('id', id)
  const result = await owned.order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (result.error) throw new Error('Your application could not be loaded. Please refresh.')
  if (result.data) return result.data as NannyApplication
  if (!profile.emailConfirmed || !profile.email) return null
  let unclaimed = db.from('nanny_applications').select('*').is('user_id', null).ilike('email', profile.email.replace(/[\\%_]/g, '\\$&'))
  if (id) unclaimed = unclaimed.eq('id', id)
  const fallback = await unclaimed.order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (fallback.error) throw new Error('Your application could not be loaded. Please refresh.')
  return fallback.data as NannyApplication | null
}
