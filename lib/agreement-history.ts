import 'server-only'
import {createHash} from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
export type AgreementHistory = { id: string; version: string; signer_name: string; accepted_at: string; generated_at: string | null; document_sha256: string; ready: boolean; legacy?:boolean }
export async function agreementHistory(db: SupabaseClient, applicationId: string): Promise<AgreementHistory[]> {
  const [result,legacy,app] = await Promise.all([
    db.from('nanny_agreement_records').select('id,version,signer_name,accepted_at,generated_at,document_sha256,document_path').eq('application_id', applicationId).order('accepted_at', { ascending: false }),
    db.from('nanny_agreement_acceptances').select('version,signer_name,accepted_at,document_sha256').eq('application_id',applicationId),
    db.from('nanny_applications').select('agreement_signed_path,agreement_submitted_path').eq('id',applicationId).maybeSingle(),
  ])
  if(result.error||legacy.error||app.error)throw new Error('Agreement history is unavailable.')
  const history:AgreementHistory[]=(result.data || []).map(({ document_path, ...row }) => ({ ...row, ready: Boolean(document_path) }))
  for(const row of legacy.data || [])history.push({...row,id:'legacy:'+row.version,generated_at:null,legacy:true,ready:row.version==='2026-11-24-revised'&&Boolean(app.data?.agreement_signed_path||app.data?.agreement_submitted_path)})
  return history.sort((a,b)=>Date.parse(b.accepted_at)-Date.parse(a.accepted_at))
}
export async function agreementPath(db: SupabaseClient, applicationId: string, recordId?: string | null, legacy = false): Promise<string | null> {
  if (recordId && !/^[0-9a-f-]{36}$/i.test(recordId)) throw new Error('Invalid agreement record.')
  if (!legacy) {
    let query = db.from('nanny_agreement_records').select('document_path').eq('application_id', applicationId)
    if (recordId) query = query.eq('id', recordId)
    const result = await query.order('accepted_at', { ascending: false }).limit(1).maybeSingle()
    if (result.error) throw new Error('Agreement lookup failed.')
    if (recordId && !result.data) return null
    if (result.data) return result.data.document_path || 'preparing'
  }
  const app = await db.from('nanny_applications').select('agreement_signed_path,agreement_submitted_path').eq('id', applicationId).maybeSingle()
  if (app.error) throw new Error('Archive lookup failed.')
  return app.data?.agreement_signed_path || app.data?.agreement_submitted_path || null
}

export async function downloadAgreement(db:SupabaseClient,applicationId:string,path:string) {
  const file=await db.storage.from('nanny-documents').download(path)
  if(file.error||!file.data)throw new Error('Agreement download failed.')
  const metadata=await db.from('nanny_agreement_records').select('pdf_sha256').eq('application_id',applicationId).eq('document_path',path).maybeSingle()
  if(metadata.error)throw new Error('Agreement integrity could not be checked.')
  const bytes=Buffer.from(await file.data.arrayBuffer())
  if(metadata.data&&createHash('sha256').update(bytes).digest('hex')!==metadata.data.pdf_sha256)throw new Error('The stored agreement fingerprint does not match.')
  return bytes
}
