'use client'

import {applicationStatusLabel} from '@/lib/application-status'
import {clientFetch} from '@/lib/client-request'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import NannyAgreementFields from './NannyAgreementFields'
import {type AgreementFields} from '@/lib/nanny-agreement-rules'
import {useNannyDraft} from '@/lib/use-nanny-draft'
import {DRAFT_KEY} from '@/lib/application-draft'
import type {AgreementHistory} from '@/lib/agreement-history'
import type { AgreementSummary } from '@/lib/nanny-onboarding'
import { documentKindLabel } from '@/lib/application-docs'
import type { DocumentKind } from '@/lib/types'
import styles from './Portal.module.css'
import NannyApplicationCorrections from './NannyApplicationCorrections'
import NannyDocumentUpload from './NannyDocumentUpload'

export type ApplicantView = {
  id: string; fullName: string; status: string; email: string; phone: string
  identityLast4: string; tier: string; submittedAt: string; interviewAt: string | null
  signedSubmitted: boolean; agreementReviewedAt: string | null; active: boolean
  reviewFeedback?: string | null
  needsCompleteApplication?: boolean
}
export default function NannyOnboardingPanel({ application, acceptance, documents,history=[] }: {
  history?:AgreementHistory[]
  application: ApplicantView | null
  acceptance: AgreementSummary | null
  documents: Array<{ id:string; kind:DocumentKind; file_name:string | null }>
}) {
  const router = useRouter(), {draft,updateDraft,clearDraft,saveStatus}=useNannyDraft(`${DRAFT_KEY}:acceptance:${application?.id || 'none'}`)
  const agreement=draft.agreement,setAgreement=(next:AgreementFields)=>updateDraft(current=>({...current,agreement:next}))
  const [busy,setBusy] = useState(false), [error,setError] = useState(''), [saved,setSaved] = useState('')
  async function accept(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setSaved('')
    try {
      const response = await clientFetch('/api/nanny/agreement',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(agreement)})
      const body = await response.json().catch(()=>({}))
      if (!response.ok) throw new Error(body.error || 'Could not save your acceptance.')
      await clearDraft(); setSaved('Your acceptance is recorded.'); router.refresh()
    } catch(error) { setError(error instanceof Error ? error.message : 'Could not connect. Please retry.') }
    finally { setBusy(false) }
  }
  if (!application) return <div className={styles.record}><h3>Start your nanny application</h3><p>Provide your required details, read the agreement and confirm acceptance before receiving a nanny account. You can follow review and activation here after email verification.</p><Link className="btn-coral" href="/become-a-nanny">Apply to join VacayNanny</Link></div>
  return <>
    <div className={styles.record}>
      <h3>Your application &amp; activation</h3>{application.reviewFeedback&&<div role="status" className="info-note"><strong>Updates requested</strong><p style={{whiteSpace:'pre-wrap'}}>{application.reviewFeedback}</p></div>}
      <dl><dt>Status</dt><dd>{application.active ? 'Active: available for approved bookings' : applicationStatusLabel(application.status)}</dd><dt>Legal name</dt><dd>{application.fullName}</dd><dt>Application email</dt><dd>{application.email}</dd><dt>Phone</dt><dd>{application.phone}</dd><dt>Identity number</dt><dd>{application.identityLast4 ? `•••• ${application.identityLast4}` : 'Needs completion'}</dd><dt>Tier</dt><dd>{application.status === 'approved' ? 'Approved: ' : 'Estimated: '}{application.tier}</dd><dt>Submitted</dt><dd>{new Date(application.submittedAt).toLocaleDateString('en-GB',{timeZone:'Africa/Nairobi'})}</dd>{application.interviewAt && <><dt>Interview</dt><dd>{new Date(application.interviewAt).toLocaleString('en-GB',{timeZone:'Africa/Nairobi'})} EAT</dd></>}</dl>
      {application.status==='changes_requested'&&<NannyApplicationCorrections/>}
      <ol className={styles.steps}><li>Agreement acceptance: {acceptance?.current ? 'recorded ✓' : 'needed'}</li><li>Identity, police clearance, references, qualifications {application.status === 'approved' ? 'verified ✓' : 'under review'}</li><li>Accepted agreement copy: {acceptance?.document_path ? 'saved securely ✓' : acceptance?.current ? 'generating automatically' : 'available after acceptance'}</li><li>Written marketplace activation {application.active ? 'confirmed ✓' : 'pending'}</li></ol>
      <p className="field-hint">Application approval and an account do not make a profile bookable. Contact the team to correct identity details or request a decision review.</p>
    </div>
    <div className={styles.record}>
      <h3>Your agreement</h3>
      {application.needsCompleteApplication ? <><p>Your existing profile is linked to an onboarding record. Complete your legal details, references, documents and agreement acceptance using your current account.</p><Link href="/nanny/onboarding" className="btn-coral">Complete my existing nanny onboarding</Link></> : acceptance?.current ? <>
        <p>You confirmed that you read, understood and accepted the agreement.</p>
        <dl><dt>Accepted by</dt><dd>{acceptance.signer_name}</dd><dt>Version</dt><dd>{acceptance.version}</dd><dt>Accepted on</dt><dd>{new Date(acceptance.accepted_at).toLocaleString('en-GB',{timeZone:'Africa/Nairobi'})} EAT</dd><dt>Payout method</dt><dd>{acceptance.payout.method === 'mpesa' ? 'M-Pesa' : acceptance.payout.bankName || 'Bank account'} · {acceptance.payout.maskedNumber}</dd><dt>Account holder</dt><dd>{acceptance.payout.accountName}</dd></dl>
        <p className="field-hint">Payout details remain subject to verification. Contact our team to change them; agreement acceptance is kept as a dated record.</p>
      </> : <form onSubmit={accept}><p className="field-hint">{saveStatus}</p><NannyAgreementFields value={agreement} onChange={setAgreement} legalName={application.fullName} /><button type="submit" className="btn-coral" disabled={busy}>{busy ? 'Recording…' : 'Record my agreement acceptance'}</button></form>}
      <div className="booking-actions"><Link href="/nanny-agreement" className="btn-ghost">Read the full agreement</Link>{(acceptance?.document_path || application.signedSubmitted || application.agreementReviewedAt) && <a href="/api/nanny/agreement" className="btn-ghost">Download my completed agreement</a>}</div>
      {acceptance && !acceptance.current && <p className="info-note">Your previous acceptance remains archived. Read and accept this new version to use the revised commercial terms.</p>}
      {history.length>0&&<details className="padded-disclosure"><summary>My agreement acceptance history</summary>{history.map(row=><p key={row.id}><strong>{row.version}</strong> · {new Date(row.accepted_at).toLocaleString('en-GB',{timeZone:'Africa/Nairobi'})} EAT<br/>{row.ready?<a href={`/api/nanny/agreement?${row.legacy?'legacy=true':'recordId='+row.id}`}>Download accepted copy</a>:row.legacy?'Archived acceptance; no individual PDF was stored':'Copy generating automatically'}</p>)}</details>}
      {error && <p className="field-error-msg" role="alert">{error}</p>}{saved && <p role="status">{saved}</p>}
    </div>
    <div className={styles.record}><h3>Your submitted documents</h3><p className="field-hint">Only you and the authorised operations team can access these onboarding files.</p>{!documents.length ? <p>No documents could be listed for this application.</p> : <ul className={styles.documentList}>{documents.map(doc=><li key={doc.id}><a href={`/api/nanny/documents/${doc.id}`}>{documentKindLabel(doc.kind)} · {doc.file_name || 'Download file'}</a></li>)}</ul>}{!['approved','rejected'].includes(application.status)&&<NannyDocumentUpload/>}</div>
  </>
}
