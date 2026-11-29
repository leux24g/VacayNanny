import {NextRequest, NextResponse} from 'next/server'
import {requireAdminProfile} from '@/lib/auth'
import {createServerClient} from '@/lib/supabase/service'
export async function PATCH(request:NextRequest,{params}:{params:Promise<{id:string}>}) {
 const admin=await requireAdminProfile()
 if(!admin)return NextResponse.json({error:'Unauthorized'},{status:401})
 const {id}=await params,body=await request.json().catch(()=>({})),db=createServerClient()
 if(body.kind==='task'&&['open','acknowledged','resolved'].includes(body.status)) {
  if(body.dueAt && !Number.isFinite(Date.parse(body.dueAt)))return NextResponse.json({error:'Choose a valid due date.'},{status:400})
  const result=await db.rpc('update_ops_task',{p_id:id,p_actor:admin.id,p_status:body.status,p_assignee:body.assignedTo||admin.id,p_due:body.dueAt||null,p_expected:body.expectedStatus||null})
  return result.error ? NextResponse.json({error:result.error.message},{status:409}) : NextResponse.json({success:true,task:result.data})
 }
 if(body.kind==='job'&&(body.confirmedNotDelivered===true||body.resumeConfirmed===true)) {
  const result=await db.rpc('retry_workflow_job',{p_id:id,p_actor:admin.id,p_confirmed_not_delivered:body.confirmedNotDelivered===true})
  return result.error ? NextResponse.json({error:result.error.message},{status:409}) : NextResponse.json({success:true})
 }
 return NextResponse.json({error:'Choose a valid follow-up action.'},{status:400})
}
