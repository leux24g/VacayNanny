import assert from 'node:assert/strict'
import type { SupabaseClient } from '@supabase/supabase-js'
import { applicationAcceptance } from '../../lib/nanny-onboarding'
import { completeApplication } from './application'
export function testAcceptance(fullName:string) {
  if(!process.env.NOTIFICATION_ENCRYPTION_KEY && !process.env.SUPABASE_SERVICE_ROLE_KEY) process.env.NOTIFICATION_ENCRYPTION_KEY='acceptance-integration-synthetic-key'
  return applicationAcceptance({...completeApplication,fullName,agreementSignerName:fullName,payoutAccountName:fullName})
}
export async function recordTestAcceptance(db:SupabaseClient,id:string,fullName:string) {
  const acceptance=testAcceptance(fullName)
  const saved=await db.rpc('record_checkbox_agreement',{p_application:id,p_actor:null,p_acceptance:acceptance});assert.ifError(saved.error)
  // Synthetic stored-copy pointer for publication gate tests. PDF bytes are tested separately.
  const current=await db.from('nanny_agreement_records').select('document_path').eq('id',saved.data).single();assert.ifError(current.error)
  if(!current.data?.document_path)assert.ifError((await db.from('nanny_agreement_records').update({document_path:`${id}/agreements/accepted/${saved.data}/fixture.pdf`,pdf_sha256:'0'.repeat(64),generated_at:new Date().toISOString()}).eq('id',saved.data)).error)
}
