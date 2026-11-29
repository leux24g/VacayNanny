'use client'
import {useState} from 'react'
import {useRouter} from 'next/navigation'
import {clientFetch,clientJson} from '@/lib/client-request'
export default function AcceptStaffInvitation({token}:{token:string}){
 const router=useRouter(),[busy,setBusy]=useState(false),[error,setError]=useState('')
 return <div><p>You will manage operations using your own account. Financial access remains with the owner.</p><button className="btn-coral" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{const r=await clientFetch('/api/admin/invitations/accept',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});const d=await clientJson(r);if(!r.ok)throw new Error(d.error);router.replace('/admin');router.refresh()}catch(e){setError(e instanceof Error?e.message:'Could not accept this invitation.');setBusy(false)}}}>{busy?'Accepting…':'Accept team invitation'}</button>{error&&<p role="alert" className="field-error-msg">{error}</p>}</div>
}
