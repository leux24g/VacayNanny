'use client'
import {useEffect,useState} from 'react'
import NannyApplicationForm from './NannyApplicationForm'
import PageShell from './PageShell'
import {resumeNannyDraft} from '@/lib/use-nanny-draft'
import type {NannyDraft} from '@/lib/application-draft'

export default function NannyApplicationEntry(props:{accountId:string;initialContact:Partial<NannyDraft>;existingApplicationId?:string}){
 const [ready,setReady]=useState(false),[error,setError]=useState(false),[attempt,setAttempt]=useState(0)
 const {accountId,existingApplicationId}=props,email=props.initialContact.email||''
 useEffect(()=>{
  let active=true
  resumeNannyDraft(accountId,email,existingApplicationId).then(()=>{if(active)setReady(true)}).catch(()=>{if(active)setError(true)})
  return ()=>{active=false}
 },[accountId,email,existingApplicationId,attempt])
 if(!ready)return <PageShell><div className="sec-inner dash-page">{error?<div role="alert"><h1>Your draft is still saved</h1><p>We could not restore it into your signed-in account. Enable browser storage and try again. Your original answers and documents have been kept.</p><button type="button" className="btn-coral" onClick={()=>{setError(false);setAttempt(value=>value+1)}}>Retry restoring my draft</button></div>:<p role="status">Restoring your application…</p>}</div></PageShell>
 return <NannyApplicationForm {...props}/>
}
