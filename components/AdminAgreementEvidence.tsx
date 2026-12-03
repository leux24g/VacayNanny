'use client'

import {clientFetch} from '@/lib/client-request'
import {useEffect,useState} from 'react'
import type { AgreementHistory } from '@/lib/agreement-history'
import type {AgreementSummary,AgreementDetails} from '@/lib/nanny-onboarding'

export default function AdminAgreementEvidence({acceptance,applicationId,isOwner=false}:{acceptance:AgreementSummary|null;applicationId:string;isOwner?:boolean}) {
  const [details,setDetails]=useState<AgreementDetails|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const [history,setHistory]=useState<AgreementHistory[]>([])
  useEffect(()=>{if(!isOwner)return;let active=true;clientFetch(`/api/admin/applications/${applicationId}/acceptance`,{cache:'no-store'}).then(r=>r.ok?r.json():Promise.reject()).then(body=>{if(active)setHistory(body.history||[])}).catch(()=>{if(active)setError('Agreement history could not be loaded. Refresh to retry.')});return ()=>{active=false}},[applicationId,isOwner])
  async function reveal() {
    if(details){setDetails(null);return}
    setBusy(true);setError('')
    try {
      const response=await clientFetch(`/api/admin/applications/${applicationId}/acceptance?details=full`,{cache:'no-store'}),body=await response.json()
      if(!response.ok)throw new Error(body.error || 'Could not load payout details.')
      setDetails(body.details)
    }catch(error){setError(error instanceof Error?error.message:'Could not connect. Please retry.')}finally{setBusy(false)}
  }
  return <div className="form-card"><h3>Agreement acceptance evidence</h3>{acceptance?.current?<>
    <p>Read, understood and accepted by <strong>{acceptance.signer_name}</strong>.</p><p>Version {acceptance.version} · {new Date(acceptance.accepted_at).toLocaleString('en-GB',{timeZone:'Africa/Nairobi'})} EAT</p>
    <details className="padded-disclosure"><summary>Document fingerprint</summary><code className="agreement-fingerprint">SHA-256: {acceptance.document_sha256}</code></details>
    <p>Payout destination: {acceptance.payout.method==='mpesa'?'M-Pesa':acceptance.payout.bankName} · {acceptance.payout.maskedNumber} · {acceptance.payout.accountName}</p>
    <button hidden={!isOwner} className="btn-ghost" type="button" onClick={reveal} disabled={busy}>{busy?'Loading…':details?'Hide private payout details':'View private payout details'}</button>
    {details&&<dl className="agreement-private-details"><dt>Account holder</dt><dd>{details.payoutAccountName}</dd><dt>Method / bank</dt><dd>{details.payoutMethod==='mpesa'?'M-Pesa':details.payoutBankName}</dd><dt>Number</dt><dd>{details.payoutAccountNumber}</dd></dl>}
  {isOwner && acceptance.document_path && <p><a className="btn-ghost" href={`/api/admin/applications/${applicationId}/agreement?recordId=${acceptance.id}`}>Download accepted agreement</a></p>}
  </>:<p role="status">The nanny must read and accept the current agreement before approval or activation. Do not accept a checkbox on their behalf.</p>}<details hidden={!isOwner} className="padded-disclosure"><summary>Acceptance history ({history.length})</summary>{history.map(row=><p key={row.id}><strong>{row.version}</strong><br/>{row.signer_name} · {new Date(row.accepted_at).toLocaleString('en-GB',{timeZone:'Africa/Nairobi'})} EAT<br/>{row.ready?<a href={`/api/admin/applications/${applicationId}/agreement?${row.legacy?'legacy=true':'recordId='+row.id}`}>Download this accepted copy</a>:row.legacy?'Archived acceptance; no individual PDF was stored':'Copy generating automatically'}</p>)}<a href={`/api/admin/applications/${applicationId}/agreement?legacy=true`}>Open archived agreement, if previously submitted</a></details>{error&&<p role="alert" className="field-error-msg">{error}</p>}</div>
}
