import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { PDFDocument, rgb } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { NANNY_AGREEMENT_PDF, NANNY_AGREEMENT_SHA256, NANNY_AGREEMENT_VERSION } from './nanny-agreement-rules'
import { openWorkflow } from './workflow-secrets'
import type { AgreementDetails } from './nanny-onboarding'
import { wrapPdfText } from './agreement-pdf'

export async function storeAcceptedAgreement(db: SupabaseClient, recordId: string) {
  const saved = await db.from('nanny_agreement_records').select('*').eq('id', recordId).single()
  if (saved.error || !saved.data) throw new Error('Accepted agreement record is unavailable.')
  const record = saved.data
  if (record.document_path) return record.document_path as string
  if (record.version !== NANNY_AGREEMENT_VERSION || record.document_sha256 !== NANNY_AGREEMENT_SHA256)
    throw new Error('The archived template for this agreement version is required.')
  const template = await readFile(join(process.cwd(), 'public', NANNY_AGREEMENT_PDF))
  if (createHash('sha256').update(template).digest('hex') !== record.document_sha256) throw new Error('Agreement template fingerprint does not match.')
  const details = openWorkflow<AgreementDetails>(record.details)
  const pdf = await PDFDocument.load(template); pdf.registerFontkit(fontkit)
  const font = await pdf.embedFont(await readFile(join(process.cwd(), 'app/fonts/DejaVuSans.ttf')), { subset: true })
  let page = pdf.addPage([595.28, 841.89]), y = 790
  const space = () => { if(y<65){page=pdf.addPage([595.28,841.89]);y=790} }
  const line = (label: string, value: string) => {
    space(); page.drawText(label, { x: 45, y, size: 9, font, color: rgb(.28,.42,.33) }); y -= 17
    for (const text of wrapPdfText(value, font, 10, 500)) { space(); page.drawText(text, { x: 45, y, size: 10, font, color: rgb(.09,.2,.3) }); y -= 15 }
    y -= 12
  }
  line('VACAYNANNY — ACCEPTED AGREEMENT', 'Mandatory online consent recorded with application details')
  line('Agreement version', record.version)
  line('Original agreement SHA-256', record.document_sha256)
  line('Acceptance record / application', record.id + ' / ' + record.application_id)
  line('Full legal name', details.fullName)
  line('National ID / passport', details.nationalIdNumber)
  line('Email and phone supplied', details.email + ' / ' + details.phone)
  line('Payout method / account holder', details.payoutMethod + ' / ' + details.payoutAccountName)
  line('Payout number / bank', details.payoutAccountNumber + (details.payoutBankName ? ' / ' + details.payoutBankName : ''))
  line('Accepted on (Africa/Nairobi)', new Date(record.accepted_at).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi' }) + ' EAT')
  line('Consent statement', record.consent_text)
  line('Acceptance method', 'Mandatory checkbox followed by online submission. No separate signatures or witness sign-offs.')
  line('Verification and activation', 'Identity verification, application review and marketplace activation are separate recorded steps.')
  pdf.setTitle('VacayNanny accepted agreement — ' + details.fullName)
  pdf.setModificationDate(new Date(record.accepted_at))
  await pdf.attach(Buffer.from(JSON.stringify({ recordId: record.id, applicationId: record.application_id, version: record.version, documentSha256: record.document_sha256, acceptedAt: record.accepted_at, acceptedUserId: record.accepted_user_id, identity: details, consent: record.consent_text, acceptanceMethod: 'online_checkbox' })), 'acceptance-record.json', { mimeType: 'application/json', description: 'Online consent evidence', creationDate: new Date(record.accepted_at) })
  const bytes = Buffer.from(await pdf.save()), sha256 = createHash('sha256').update(bytes).digest('hex')
  const path = `${record.application_id}/agreements/accepted/${record.id}/${sha256}.pdf`
  const cleanup = await db.rpc('enqueue_workflow_job', { p_kind: 'application_upload_cleanup', p_payload: { entries: [{ bucket: 'nanny-documents', path }] }, p_key: `accepted-agreement-cleanup:${sha256}` })
  if (cleanup.error) throw new Error('Could not stage the accepted agreement safely.')
  const upload = await db.storage.from('nanny-documents').upload(path, bytes, { contentType: 'application/pdf', upsert: false })
  if (upload.error) {
    const existing = await db.storage.from('nanny-documents').download(path)
    if (existing.error || createHash('sha256').update(Buffer.from(await existing.data!.arrayBuffer())).digest('hex') !== sha256) throw new Error('Could not store the accepted agreement.')
  }
  const recorded = await db.from('nanny_agreement_records').update({ document_path: path, pdf_sha256: sha256, generated_at: new Date().toISOString() }).eq('id', record.id).is('document_path', null).select('document_path').maybeSingle()
  if (recorded.error) throw new Error('Could not record the accepted copy. The durable job will retry.')
  if (recorded.data) return recorded.data.document_path as string
  const current = await db.from('nanny_agreement_records').select('document_path').eq('id', record.id).single()
  if (current.error || !current.data?.document_path) throw new Error('Could not confirm accepted copy storage.')
  return current.data.document_path as string
}
