import {before,after,test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {createClient,type SupabaseClient} from '@supabase/supabase-js'
import {localCredentials} from '../scripts/local-database.mjs'
import {sealWorkflow} from '../lib/workflow-secrets'
import {NANNY_AGREEMENT_VERSION,NANNY_AGREEMENT_SHA256} from '../lib/nanny-agreement-rules'
let db:SupabaseClient,owner:string,staff:string,family:string,ownerClient:SupabaseClient,staffClient:SupabaseClient
const users:string[]=[],tasks:string[]=[],books:string[]=[],apps:string[]=[],files:string[]=[],notices:string[]=[],enquiries:string[]=[]
const password='Mvp1-test-'+randomUUID(),epoch=new Date().toISOString(),date=(n:number)=>new Date(Date.now()+n*86400000).toISOString().slice(0,10)
before(async()=>{
 const c=await localCredentials();Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:c.url,NEXT_PUBLIC_SUPABASE_ANON_KEY:c.anonKey,SUPABASE_SERVICE_ROLE_KEY:c.serviceKey,NOTIFICATION_ENCRYPTION_KEY:'mvp1-isolated-synthetic-secret',EMAIL_DELIVERY_MODE:'disabled'})
 db=createClient(c.url,c.serviceKey,{auth:{persistSession:false}})
 for(const role of ['owner','staff','parent']){const email=`TEST-${role}-${randomUUID()}@example.test`,u=await db.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name:'TEST RECORD '+role}});assert.ifError(u.error);const id=u.data.user!.id;users.push(id);if(role==='parent'){family=id;continue}assert.ifError((await db.from('profiles').update({role:'admin'}).eq('id',id)).error);const client=createClient(c.url,c.anonKey,{auth:{persistSession:false}}),login=await client.auth.signInWithPassword({email,password});assert.ifError(login.error);const claims=JSON.parse(Buffer.from(login.data.session!.access_token.split('.')[1],'base64url').toString());assert.ifError((await db.rpc('record_email_otp_session',{p_session:claims.session_id,p_user:id})).error);if(role==='owner'){owner=id;ownerClient=client;assert.ifError((await db.rpc('bootstrap_workspace_owner',{p_user:id})).error)}else{staff=id;staffClient=client}}
})
after(async()=>{
 if(!db)return
 await db.from('enquiry_correspondence').delete().in('actor_id',users)
 await db.from('staff_invitations').delete().eq('invited_by',owner)
 await db.from('staff_access').delete().in('user_id',users)
 if(tasks.length)await db.from('ops_tasks').delete().in('id',tasks)
 if(books.length){await db.from('workflow_audit').delete().in('entity_id',books);await db.from('bookings').delete().in('id',books)}
 if(apps.length){await db.from('workflow_audit').delete().in('entity_id',apps);await db.from('nanny_applications').delete().in('id',apps)}
 if(enquiries.length)await db.from('contact_messages').delete().in('id',enquiries)
 if(files.length)await db.storage.from('nanny-documents').remove(files)
 const jobs=await db.from('workflow_jobs').select('id,dedupe_key');const ownJobs=(jobs.data||[]).filter(j=>notices.includes(j.dedupe_key)||apps.some(id=>j.dedupe_key.includes(id))||enquiries.some(id=>j.dedupe_key.includes(id)));if(ownJobs.length)await db.from('workflow_jobs').delete().in('id',ownJobs.map(j=>j.id))
 await db.from('workflow_audit').delete().in('actor_id',users)
 for(const id of users)await db.auth.admin.deleteUser(id)
})
test('owner-only permissions and financial policies are enforced by real authenticated database sessions',async()=>{
 assert.equal((await ownerClient.rpc('is_owner')).data,true);assert.equal((await staffClient.rpc('is_owner')).data,false)
 const row=await db.from('bookings').insert({parent_name:'TEST RECORD family',parent_id:family,email:'test@example.test',destination:'Diani',check_in:date(30),check_out:date(32),children_count:'1',nannies_needed:'1',total_amount_kes:4400}).select('id').single();assert.ifError(row.error);books.push(row.data!.id)
 assert.equal((await staffClient.from('bookings').select('*').eq('id',row.data!.id)).data?.length,0)
 assert.equal((await ownerClient.from('bookings').select('total_amount_kes').eq('id',row.data!.id)).data?.[0]?.total_amount_kes,4400)
 assert.ok((await staffClient.from('payment_attempts').select('*')).error)
 assert.ok((await staffClient.rpc('manage_staff_access',{p_actor:staff,p_user:owner,p_active:false,p_remove:false})).error)
})
test('invitations require the matching verified identity, are replay safe and can be revoked',async()=>{
 const user=await db.auth.admin.getUserById(family),token=randomUUID(),hash=createHash('sha256').update(token).digest('hex')
 const invite=await db.rpc('invite_staff',{p_actor:owner,p_email:user.data.user!.email,p_hash:hash,p_notice:sealWorkflow({to:user.data.user!.email,subject:'TEST RECORD invitation',html:'Test invitation only'})});assert.ifError(invite.error);notices.push('staff-invite:'+invite.data)
 assert.ok((await db.rpc('accept_staff_invitation',{p_actor:staff,p_verified_email:user.data.user!.email,p_hash:hash})).error)
 assert.ifError((await db.rpc('accept_staff_invitation',{p_actor:family,p_verified_email:user.data.user!.email,p_hash:hash})).error)
 assert.ifError((await db.rpc('accept_staff_invitation',{p_actor:family,p_verified_email:user.data.user!.email,p_hash:hash})).error)
 assert.equal((await db.from('profiles').select('role').eq('id',family).single()).data!.role,'admin')
 assert.ifError((await db.rpc('manage_staff_access',{p_actor:owner,p_user:family,p_active:false,p_remove:false})).error)
 assert.equal((await db.from('profiles').select('role').eq('id',family).single()).data!.role,'parent')
 assert.ok((await db.rpc('manage_staff_access',{p_actor:owner,p_user:owner,p_active:false,p_remove:true})).error)
 const second=await db.rpc('invite_staff',{p_actor:owner,p_email:user.data.user!.email,p_hash:createHash('sha256').update('second'+token).digest('hex'),p_notice:sealWorkflow({to:user.data.user!.email,subject:'TEST RECORD invitation',html:'Test'})});assert.ifError(second.error);notices.push('staff-invite:'+second.data)
 await db.from('staff_invitations').update({revoked_at:epoch}).eq('id',second.data)
 assert.ok((await db.rpc('accept_staff_invitation',{p_actor:family,p_verified_email:user.data.user!.email,p_hash:createHash('sha256').update('second'+token).digest('hex')})).error)
})
test('follow-up take and resolution persist, repeated clicks are idempotent, and resolved work does not reopen',async()=>{
 const row=await db.from('ops_tasks').insert({kind:'TEST RECORD follow-up',summary:'Controlled persistence regression',dedupe_key:randomUUID()}).select('*').single();assert.ifError(row.error);const id=row.data!.id;tasks.push(id)
 const take=await db.rpc('update_ops_task',{p_id:id,p_actor:staff,p_status:'acknowledged',p_assignee:staff,p_due:new Date(Date.now()+86400000).toISOString(),p_expected:'open'});assert.ifError(take.error);assert.equal(take.data.assigned_to,staff)
 for(let n=0;n<2;n++){const r=await db.rpc('update_ops_task',{p_id:id,p_actor:staff,p_status:'resolved',p_expected:'acknowledged'});assert.ifError(r.error);assert.equal(r.data.status,'resolved')}
 assert.equal((await db.rpc('update_ops_task',{p_id:id,p_actor:staff,p_status:'acknowledged',p_expected:'open'})).data.status,'resolved')
 assert.equal((await db.from('ops_tasks').select('status').eq('id',id).single()).data!.status,'resolved')
 assert.equal((await db.from('workflow_audit').select('id').eq('entity_id',id).eq('action','resolved')).data!.length,1)
})
async function applicant(tier:string){
 const created=await db.auth.admin.createUser({email:`TEST-${tier}-${randomUUID()}@example.test`,password,email_confirm:true});assert.ifError(created.error);const uid=created.data.user!.id;users.push(uid)
 const id=randomUUID(),name='TEST RECORD '+tier;const row=await db.from('nanny_applications').insert({id,user_id:uid,email:created.data.user!.email,full_name:name,date_of_birth:'1990-01-01',phone:'+254700000000',national_id_number:'TEST-ID',estimated_tier:tier,status:'pending'});assert.ifError(row.error);apps.push(id)
 const refs=[0,1].map(i=>({application_id:id,full_name:'TEST Reference '+i,phone:'+25470000000'+i,sort_order:i}));assert.ifError((await db.from('nanny_references').insert(refs)).error)
 assert.ifError((await db.from('nanny_documents').insert(['photo','id_front','id_back','selfie','cogc'].map(kind=>({application_id:id,kind,storage_path:`nanny-documents/${id}/${kind}`,file_name:'TEST RECORD'})))).error)
 assert.ifError((await db.from('nanny_agreement_acceptances').insert({application_id:id,version:NANNY_AGREEMENT_VERSION,document_sha256:NANNY_AGREEMENT_SHA256,signer_name:name,details:sealWorkflow({testRecord:true})})).error)
 return {id,uid,name,refs}
}
test('Bronze, Silver and Gold document reviews approve without an interview while retaining all other evidence gates',async()=>{
 for(const tier of ['bronze','silver','gold']){
  const a=await applicant(tier),checks={identity:true,policeClearance:true,references:true,qualifications:true}
  const blocked=await db.rpc('review_nanny_application',{p_id:a.id,p_actor:staff,p_changes:{status:'approved',vetting_checks:{...checks,references:false}}});assert.ok(blocked.error)
  const approved=await db.rpc('review_nanny_application',{p_id:a.id,p_actor:staff,p_changes:{status:'approved',vetting_checks:checks}});assert.ifError(approved.error)
  const saved=await db.from('nanny_applications').select('status,interview_at,agreement_reviewed_at').eq('id',a.id).single();assert.equal(saved.data!.status,'approved');assert.equal(saved.data!.interview_at,null);assert.equal(saved.data!.agreement_reviewed_at,null)
 }
})
test('signed PDFs can be staged before approval, retain filename and bytes, and require owner review after approval',async()=>{
 const a=await applicant('bronze'),path=`${a.id}/agreements/${randomUUID()}.pdf`,bytes=Buffer.from('%PDF-1.4\nTEST RECORD ONLY\n%%EOF');files.push(path)
 assert.ifError((await db.storage.from('nanny-documents').upload(path,bytes,{contentType:'application/pdf'})).error)
 assert.ifError((await db.rpc('stage_nanny_agreement',{p_id:a.id,p_actor:staff,p_path:path,p_name:'TEST signed agreement.pdf'})).error)
 assert.ok((await db.rpc('record_nanny_agreement',{p_id:a.id,p_actor:owner,p_path:path})).error)
 assert.ifError((await db.rpc('review_nanny_application',{p_id:a.id,p_actor:staff,p_changes:{status:'approved',vetting_checks:{identity:true,policeClearance:true,references:true,qualifications:true}}})).error)
 assert.ok((await db.rpc('record_nanny_agreement',{p_id:a.id,p_actor:staff,p_path:path})).error)
 assert.ifError((await db.rpc('record_nanny_agreement',{p_id:a.id,p_actor:owner,p_path:path})).error)
 const saved=await db.from('nanny_applications').select('agreement_submitted_name,agreement_reviewed_by,agreement_signed_path').eq('id',a.id).single();assert.equal(saved.data!.agreement_submitted_name,'TEST signed agreement.pdf');assert.equal(saved.data!.agreement_reviewed_by,owner);assert.equal(saved.data!.agreement_signed_path,path)
 assert.deepEqual(Buffer.from(await (await db.storage.from('nanny-documents').download(path)).data!.arrayBuffer()),bytes)
})
test('requested changes persist with feedback, preserve documents and re-enter review without granting approval',async()=>{
 const a=await applicant('silver')
 assert.ok((await db.rpc('review_nanny_application',{p_id:a.id,p_actor:staff,p_changes:{status:'changes_requested'}})).error)
 assert.ifError((await db.rpc('review_nanny_application',{p_id:a.id,p_actor:staff,p_changes:{status:'changes_requested',review_feedback:'Please correct your phone number.'}})).error)
 assert.ifError((await db.rpc('save_application_corrections',{p_id:a.id,p_actor:a.uid,p_changes:{phone:'+254711111111',working_hours_anytime:true,earliest_start:'08:00',latest_end:'17:00'},p_references:a.refs})).error)
 const row=await db.from('nanny_applications').select('status,phone,vetting_checks,working_hours_anytime,earliest_start,latest_end').eq('id',a.id).single();assert.equal(row.data!.status,'reviewing');assert.equal(row.data!.phone,'+254711111111');assert.deepEqual(row.data!.vetting_checks,{});assert.equal(row.data!.working_hours_anytime,true);assert.equal(row.data!.earliest_start,null);assert.equal(row.data!.latest_end,null)
 assert.equal((await db.from('nanny_documents').select('id').eq('application_id',a.id)).data!.length,5)
 assert.ok((await db.rpc('save_application_corrections',{p_id:a.id,p_actor:staff,p_changes:{phone:'invalid'},p_references:a.refs})).error)
})
test('official replies are attributable, create one durable job per request and retain correspondence on retry',async()=>{
 const id=randomUUID(),key=randomUUID();enquiries.push(id)
 assert.ifError((await db.from('contact_messages').insert({id,name:'TEST RECORD customer',email:'synthetic@example.test',message:'Controlled enquiry'})).error)
 const body={p_actor:staff,p_kind:'contact',p_source:id,p_subject:'TEST RECORD reply',p_body:'A controlled official reply.',p_key:key,p_notice:sealWorkflow({officialCorrespondence:true,to:'synthetic@example.test',subject:'TEST RECORD reply',html:'Controlled local test'})}
 const first=await db.rpc('queue_enquiry_reply',body),second=await db.rpc('queue_enquiry_reply',body);assert.ifError(first.error);assert.ifError(second.error);assert.equal(first.data,second.data);notices.push('enquiry-reply:'+first.data)
 const rows=await db.from('enquiry_correspondence').select('actor_id,subject,body,job_id').eq('source_id',id);assert.equal(rows.data!.length,1);assert.equal(rows.data![0].actor_id,staff);assert.ok(rows.data![0].job_id)
 assert.ok((await staffClient.from('enquiry_correspondence').select('*')).error)
 // The scheduled 30-day job cleanup must retain the conversation and remain runnable.
 const old=new Date(Date.now()-31*86400000).toISOString()
 assert.ifError((await db.from('enquiry_correspondence').update({accepted_at:old}).eq('id',first.data)).error)
 assert.ifError((await db.from('workflow_jobs').update({status:'completed',completed_at:old}).eq('id',rows.data![0].job_id)).error)
 assert.ifError((await db.rpc('run_workflow_automation')).error)
 const retained=await db.from('enquiry_correspondence').select('body,job_id,accepted_at').eq('id',first.data).single()
 assert.ifError(retained.error);assert.equal(retained.data!.job_id,null);assert.equal(retained.data!.body,body.p_body);assert.ok(retained.data!.accepted_at)
})
