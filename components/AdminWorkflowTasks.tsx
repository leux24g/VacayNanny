'use client'

import {clientFetch,clientJson} from '@/lib/client-request'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import DatePicker from './DatePicker'
import {fromNairobiDatetimeLocal,toNairobiDatetimeLocal} from '@/lib/application-docs'
export type OpsTask = {
  due_at?: string | null
  resolved_at?: string | null
  id: string
  kind: string
  summary: string
  status: 'open' | 'acknowledged' | 'resolved'
  assigned_to: string | null
  created_at: string
  booking_id: string | null
}
export type FailedJob = {
  delivery_started_at?:string | null
  delivery_accepted_at?:string | null
  id: string
  kind: string
  status: string
  attempts: number
  last_error: string | null
  created_at: string
}
export type QueueHealth = {
  ready:number; scheduled:number; processing:number; stale:number; failed:number
  oldestReadyAt:string | null; lastSuccessAt:string | null; workerStale?:boolean
  lastRun:{ startedAt:string; finishedAt:string|null; status:string; processed:number; failed:number; error:string|null } | null
}
export default function AdminWorkflowTasks({tasks,failedJobs,onOpenBooking,queueHealth,operators=[]}:{
 tasks:OpsTask[]; failedJobs:FailedJob[]; onOpenBooking:(id:string)=>void;queueHealth?:QueueHealth|null;
 operators?:Array<{id:string;fullName:string;email:string|null}>
}) {
 const router=useRouter(),[source,setSource]=useState(tasks),[now]=useState(()=>Date.now()),[rows,setRows]=useState(tasks),[filter,setFilter]=useState('open'),[busy,setBusy]=useState(''),[error,setError]=useState(''),[saved,setSaved]=useState('')
 if(source!==tasks){setSource(tasks);setRows(tasks)}
 const overdue=(t:OpsTask)=>t.status!=='resolved'&&!!t.due_at&&Date.parse(t.due_at)<now
 async function update(id:string,body:Record<string,unknown>){
  setBusy(id);setError('');setSaved('')
  try{
   const response=await clientFetch(`/api/admin/workflow/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
   const data=await clientJson(response);if(!response.ok)throw new Error(data.error||'Could not save the follow-up.')
   if(data.task)setRows(current=>current.map(t=>t.id===id?data.task:t))
   setSaved(body.status==='resolved'?'Follow-up resolved.':'Follow-up saved.');router.refresh()
  }catch(e){setError(e instanceof Error?e.message:'Could not update this follow-up. Please retry.')}finally{setBusy('')}
 }
 const counts={open:rows.filter(t=>t.status==='open').length,acknowledged:rows.filter(t=>t.status==='acknowledged').length,overdue:rows.filter(overdue).length,resolved:rows.filter(t=>t.status==='resolved').length}
 const shown=rows.filter(t=>filter==='overdue'?overdue(t):filter==='all'||t.status===filter)
 return <section className="ops-stack"><h2>Operations follow-ups</h2><p>Review new work, take ownership and track each follow-up through resolution. All unresolved work and the latest 200 resolved follow-ups are shown.</p>
  <div className="queue-stats" aria-label="Follow-up summary">{[['open','To review'],['acknowledged','Awaiting action'],['overdue','Overdue'],['resolved','Resolved']].map(([key,label])=><button className="ops-card" key={key} onClick={()=>setFilter(key)}><strong>{counts[key as keyof typeof counts]}</strong> {label}</button>)}</div>
  <div className="ops-filter-pills" aria-label="Follow-up status">{[['open','Open'],['acknowledged','In progress'],['overdue','Overdue'],['resolved','Resolved'],['all','All']].map(([key,label])=><button type="button" key={key} className={filter===key?'active':''} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}</button>)}</div>
  {error&&<p role="alert" className="field-error-msg">{error}</p>}{saved&&<p role="status">{saved}</p>}
  {!shown.length&&<p>No follow-ups in this view.</p>}
  {shown.map(task=><article className="ops-card" key={task.id}>
   <header className="ops-card-head"><h3>{task.kind.replaceAll('_',' ')}</h3><span className={`ops-pill ${task.status==='resolved'?'is-live':''}`}>{overdue(task)?'Overdue':task.status==='acknowledged'?'In progress':task.status==='resolved'?'Resolved':'Open'}</span></header>
   <p>{task.summary}</p><dl className="review-row"><dt>Created</dt><dd>{new Date(task.created_at).toLocaleString('en-GB',{timeZone:'Africa/Nairobi'})} EAT</dd><dt>Due</dt><dd>{task.due_at?new Date(task.due_at).toLocaleString('en-GB',{timeZone:'Africa/Nairobi'})+' EAT':'No due date'}</dd><dt>Assigned to</dt><dd>{operators.find(o=>o.id===task.assigned_to)?.fullName||operators.find(o=>o.id===task.assigned_to)?.email||(task.assigned_to?'Former administrator':'Unassigned')}</dd></dl>
   {task.booking_id&&<p>Booking {task.booking_id.slice(0,8)}</p>}
   <div className="booking-actions">{task.booking_id&&<button className="btn-ghost" onClick={()=>onOpenBooking(task.booking_id!)}>Open booking</button>}
   {task.status!=='resolved'&&<><button className="btn-ghost" disabled={busy===task.id} onClick={()=>update(task.id,{kind:'task',status:'acknowledged',expectedStatus:task.status})}>Take follow-up</button><button className="btn-coral" disabled={busy===task.id} onClick={()=>update(task.id,{kind:'task',status:'resolved',expectedStatus:task.status})}>Mark resolved</button></>}</div>
   {task.status!=='resolved'&&<details className="padded-disclosure"><summary>Assignment and due date</summary><form onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);void update(task.id,{kind:'task',status:task.status,expectedStatus:task.status,assignedTo:form.get('assignedTo'),dueAt:fromNairobiDatetimeLocal(String(form.get('dueAt')||''))})}}><label>Administrator<select name="assignedTo" defaultValue={task.assigned_to||''}><option value="">Assign to me</option>{operators.map(o=><option key={o.id} value={o.id}>{o.fullName||o.email}</option>)}</select></label><label htmlFor={`due-${task.id}`}>Due date and time (EAT)</label><DatePicker id={`due-${task.id}`} name="dueAt" type="datetime-local" calendarLabel="follow-up due date" defaultValue={toNairobiDatetimeLocal(task.due_at)}/><button className="btn-ghost" disabled={busy===task.id}>Save assignment</button></form></details>}
  </article>)}
  {queueHealth&&<details className="padded-disclosure"><summary>Background delivery health</summary><p>{queueHealth.ready} ready · {queueHealth.scheduled} scheduled · {queueHealth.processing} processing · {queueHealth.stale} interrupted · {queueHealth.failed} need review</p><p>Interrupted jobs are recovered after three minutes. Transient failures retry with bounded backoff; uncertain email deliveries require review.</p>{queueHealth.workerStale&&<p role="alert" className="field-error-msg">The scheduled worker needs attention.</p>}</details>}
  {failedJobs.map(job=><article className="ops-card" key={job.id}><h3>Notification needs attention</h3><p>{job.kind} · {job.attempts} attempts</p><p>{job.last_error}</p><button className="btn-ghost" disabled={busy===job.id} onClick={()=>{if(job.delivery_accepted_at)void update(job.id,{kind:'job',resumeConfirmed:true});else if(window.confirm('Check the provider delivery log first. Retry only if this notification was not delivered.'))void update(job.id,{kind:'job',confirmedNotDelivered:true})}}>{job.delivery_accepted_at?'Resume saved delivery':'Retry after checking delivery'}</button></article>)}
 </section>
}
