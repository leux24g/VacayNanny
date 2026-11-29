import {NextRequest,NextResponse} from 'next/server'
import {requireAdminProfile} from '@/lib/auth'
import {createServerClient} from '@/lib/supabase/service'
import {sealWorkflow} from '@/lib/workflow-secrets'
import {escapeHtml,emailLogo} from '@/lib/application-email-templates'
import {emailSettings} from '@/lib/email-settings'
async function context(params:Promise<{kind:string;id:string}>){
 const admin=await requireAdminProfile();if(!admin)return {error:NextResponse.json({error:'Unauthorized'},{status:401})}
 const {kind,id}=await params;if(!['contact','waitlist','reference'].includes(kind)||!/^[0-9a-f-]{36}$/i.test(id))return {error:NextResponse.json({error:'Choose an enquiry.'},{status:400})}
 const db=createServerClient(),source=await db.from(kind==='contact'?'contact_messages':kind==='reference'?'nanny_references':'waitlist').select('id,email').eq('id',id).maybeSingle()
 if(source.error||!source.data)return {error:NextResponse.json({error:'Enquiry unavailable.'},{status:404})}
 return {admin,kind,id,db,source:source.data}
}
export async function GET(_r:NextRequest,{params}:{params:Promise<{kind:string;id:string}>}){
 const c=await context(params);if(c.error)return c.error
 const result=await c.db!.from('enquiry_correspondence').select('id,actor_id,subject,body,created_at,accepted_at,job_id').eq('source_kind',c.kind!).eq('source_id',c.id!).order('created_at',{ascending:true})
 if(result.error)return NextResponse.json({error:'Correspondence could not be loaded.'},{status:503})
 const [people,jobs]=await Promise.all([c.db!.from('profiles').select('id,full_name').in('id',[...new Set((result.data||[]).map(r=>r.actor_id))]),c.db!.from('workflow_jobs').select('id,status').in('id',(result.data||[]).flatMap(r=>r.job_id?[r.job_id]:[]))])
 return NextResponse.json({replies:(result.data||[]).map(r=>({...r,administrator:people.data?.find(p=>p.id===r.actor_id)?.full_name||'Former administrator',deliveryStatus:r.accepted_at?'Accepted by mail provider':jobs.data?.find(j=>j.id===r.job_id)?.status==='failed'?'Needs delivery review':'Queued'})),sender:emailSettings().from},{headers:{'Cache-Control':'private, no-store'}})
}
export async function POST(request:NextRequest,{params}:{params:Promise<{kind:string;id:string}>}){
 const c=await context(params);if(c.error)return c.error
 const body=await request.json().catch(()=>({})),subject=String(body.subject||'').trim(),text=String(body.body||'').trim(),key=String(body.requestKey||'')
 if(!subject||subject.length>200||/[\r\n]/.test(subject)||!text||text.length>5000||!/^[0-9a-f-]{36}$/i.test(key))return NextResponse.json({error:'Enter a subject and reply up to 5,000 characters.'},{status:400})
 const footer=`VacayNanny team\nHandled by ${c.admin!.full_name}`
 const notice=sealWorkflow({officialCorrespondence:true,to:c.source!.email,subject,text:text+'\n\n'+footer,html:emailLogo()+`<p style="white-space:pre-wrap">${escapeHtml(text)}</p><p>VacayNanny team<br>Handled by ${escapeHtml(c.admin!.full_name)}</p>`})
 const result=await c.db!.rpc('queue_enquiry_reply',{p_actor:c.admin!.id,p_kind:c.kind,p_source:c.id,p_subject:subject,p_body:text,p_key:key,p_notice:notice})
 return result.error?NextResponse.json({error:'The reply could not be queued. Your draft is preserved; please retry.'},{status:503}):NextResponse.json({success:true,id:result.data,message:'Reply queued from the official VacayNanny mailbox.'})
}
