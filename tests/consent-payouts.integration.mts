import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'
import {PDFDocument} from 'pdf-lib'
import {writeFile,mkdir} from 'node:fs/promises'
import {localCredentials} from '../scripts/local-database.mjs'
import {applicationAcceptance,loadAgreementSummary} from '../lib/nanny-onboarding'
import {storeAcceptedAgreement} from '../lib/accepted-agreement'
import {agreementHistory,agreementPath,downloadAgreement} from '../lib/agreement-history'
import {payoutCsv} from '../lib/nanny-payouts'
import {calculateAllocation} from '../lib/commercial-terms'
import {completeApplication} from './fixtures/application'
import {sealWorkflow} from '../lib/workflow-secrets'

test('online consent creates immutable private copies and verified work creates a deduplicated 24-hour financial ledger',async()=>{
 const config=await localCredentials(),db=createClient(config.url,config.serviceKey,{auth:{persistSession:false}}),anon=createClient(config.url,config.anonKey,{auth:{persistSession:false}})
 const env={...process.env};Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:config.url,SUPABASE_SERVICE_ROLE_KEY:config.serviceKey,NOTIFICATION_ENCRYPTION_KEY:'consent-payout-local-only'})
 const password='Strong-local-'+randomUUID()
 const ids={users:[] as string[],apps:[] as string[],nannies:[] as string[],books:[] as string[],care:[] as string[],paths:[] as string[],records:[] as string[]},stamp=new Date().toISOString()
 try {
  for(const role of ['admin','admin','nanny'] as const){const u=await db.auth.admin.createUser({email:`TEST-consent-${randomUUID()}@example.test`,email_confirm:true,password});assert.ifError(u.error);const id=u.data.user!.id;ids.users.push(id);assert.ifError((await db.from('profiles').update({role}).eq('id',id)).error)}
  const [owner,staff,nannyUser]=ids.users;assert.ifError((await db.rpc('bootstrap_workspace_owner',{p_user:owner})).error)
  const name='Synthetic Applicant',email=(await db.auth.admin.getUserById(nannyUser)).data.user!.email!
  for(const tier of ['bronze','silver','gold']){
   const id=randomUUID();ids.apps.push(id)
   assert.ifError((await db.from('nanny_applications').insert({id,user_id:tier==='bronze'?nannyUser:null,email:tier==='bronze'?email:`TEST-${id}@example.test`,full_name:name,date_of_birth:'1990-01-01',national_id_number:'TEST-ID',phone:'712345678',country_code:'+254',estimated_tier:tier,status:'pending'})).error)
   const body={...completeApplication,email:tier==='bronze'?email:`TEST-${id}@example.test`,countryCode:'+254'}
   const missing=await db.rpc('record_checkbox_agreement',{p_application:id,p_actor:null,p_acceptance:applicationAcceptance({...body,agreementAccepted:false})});assert.ok(missing.error,'Consent is enforced by the database, not just the form.')
   assert.ok((await anon.rpc('record_checkbox_agreement',{p_application:id,p_actor:null,p_acceptance:applicationAcceptance(body)})).error)
   const saved=await db.rpc('record_checkbox_agreement',{p_application:id,p_actor:tier==='bronze'?nannyUser:null,p_acceptance:applicationAcceptance(body)});assert.ifError(saved.error);ids.records.push(saved.data)
   const copy=await storeAcceptedAgreement(db,saved.data);ids.paths.push(copy)
   assert.equal(await storeAcceptedAgreement(db,saved.data),copy,'Retries reuse the saved document.')
   const replay=await db.rpc('record_checkbox_agreement',{p_application:id,p_actor:null,p_acceptance:applicationAcceptance(body)});assert.ifError(replay.error);assert.equal(replay.data,saved.data)
   const metadata=await db.from('nanny_agreement_records').select('*').eq('id',saved.data).single();assert.ifError(metadata.error)
   assert.ok(Date.parse(metadata.data!.accepted_at)>=Date.parse(stamp));assert.equal(metadata.data!.details.fullName,undefined);assert.ok(metadata.data!.details.data)
   assert.ok((await db.from('nanny_agreement_records').update({accepted_at:'2020-01-01'}).eq('id',saved.data)).error)
   assert.ok((await db.from('nanny_agreement_records').update({document_path:'overwrite.pdf'}).eq('id',saved.data)).error)
   const download=await db.storage.from('nanny-documents').download(copy);assert.ifError(download.error)
   const verifiedDownload=await downloadAgreement(db,id,copy);assert.ok(verifiedDownload.length>1000)
   const bytes=Buffer.from(await download.data!.arrayBuffer());assert.equal(createHash('sha256').update(bytes).digest('hex'),metadata.data!.pdf_sha256)
   const pdf=await PDFDocument.load(bytes);assert.ok(pdf.getPageCount()>3);assert.match(pdf.getTitle()!,/accepted agreement/)
   assert.ok((await anon.storage.from('nanny-documents').download(copy)).error);assert.ok((await anon.from('nanny_agreement_records').select('*')).error)
   assert.equal((await loadAgreementSummary(db,id))!.current,true)
   assert.equal(await agreementPath(db,randomUUID(),saved.data),null,'A record ID cannot cross application ownership.')
   assert.ifError((await db.from('nanny_applications').update({status:'approved',vetting_checks:{identity:true,policeClearance:true,references:true,qualifications:true}}).eq('id',id)).error)
   if(tier==='silver'){
    const previousId=randomUUID(),previousRecord={...metadata.data!,id:previousId,version:'2026-12-03-consent-22',document_sha256:'f097cfedd0258809d0a3028ea92a6d477666126990fb745b89b2fa0dd4519874',accepted_at:new Date().toISOString(),document_path:null,pdf_sha256:null,generated_at:null}
    assert.ifError((await db.from('nanny_agreement_records').insert(previousRecord)).error);ids.records.push(previousId);ids.paths.push(await storeAcceptedAgreement(db,previousId))
    assert.equal((await loadAgreementSummary(db,id))!.current,true,'A cosmetic revision must not invalidate acceptance of identical commission/payout terms.')
   }
   const nid=randomUUID();ids.nannies.push(nid);assert.ifError((await db.from('nannies').insert({id:nid,application_id:id,user_id:tier==='bronze'?nannyUser:null,display_name:name,slug:'test-'+nid,tier,is_active:false})).error)
  }

  for(const actor of [owner,staff]) {
   const auth=createClient(config.url,config.anonKey,{auth:{persistSession:false}}),identity=(await db.auth.admin.getUserById(actor)).data.user!
   const session=await auth.auth.signInWithPassword({email:identity.email!,password});assert.ifError(session.error)
   const sessionId=JSON.parse(Buffer.from(session.data.session!.access_token.split('.')[1],'base64url').toString()).session_id
   assert.ifError((await db.rpc('record_email_otp_session',{p_session:sessionId,p_user:actor})).error)
   const access=await auth.storage.from('nanny-documents').download(ids.paths[0])
   if(actor===owner){assert.ifError(access.error);assert.ok((await auth.storage.from('nanny-documents').upload(ids.paths[0],Buffer.from('overwrite'),{contentType:'application/pdf',upsert:true})).error,'Even the owner cannot replace an accepted PDF through client Storage.')}else assert.ok(access.error,'Verified operations staff cannot access confidential accepted PDFs.')
   assert.ok((await auth.from('nanny_payouts').select('*')).error)
  }
  const app=ids.apps[0],first=ids.records[0]
  // A formatting revision must not strand a previous version's pending PDF job.
  const currentRow=(await db.from('nanny_agreement_records').select('*').eq('id',first).single()).data!
  const archivedId=randomUUID()
  assert.ifError((await db.from('nanny_agreement_records').insert({...currentRow,id:archivedId,version:'2026-12-03-consent-22',document_sha256:'f097cfedd0258809d0a3028ea92a6d477666126990fb745b89b2fa0dd4519874',accepted_at:new Date(Date.now()-86400000).toISOString(),document_path:null,pdf_sha256:null,generated_at:null})).error)
  ids.records.push(archivedId)
  const archivedPath=await storeAcceptedAgreement(db,archivedId);ids.paths.push(archivedPath)
  const oldPdf=await PDFDocument.load(await downloadAgreement(db,app,archivedPath))
  assert.equal(oldPdf.getPage(0).getWidth(),595.28,'The original A4 template is retained for old acceptance records.')
  const formattedBytes=await downloadAgreement(db,app,ids.paths[0]),formattedPdf=await PDFDocument.load(formattedBytes)
  assert.equal(formattedPdf.getPage(0).getWidth(),612,'New acceptance uses the supplied letter-size design.')
  await mkdir('artifacts/agreement-format',{recursive:true})
  await writeFile('artifacts/agreement-format/synthetic-accepted.pdf',formattedBytes,{mode:0o600})

  assert.ifError((await db.from('nanny_agreement_acceptances').insert({application_id:app,version:'2026-11-24-revised',document_sha256:'9eb913dbb9d462385a60abf97ddb478dc48f13519aab258ae78d4257ba98fc71',signer_name:name,accepted_at:'2026-11-24T00:00:00Z',details:sealWorkflow({legacy:'untouched'})})).error)
  const renewal=await db.rpc('accept_nanny_agreement',{p_application:app,p_actor:nannyUser,p_acceptance:applicationAcceptance({...completeApplication,email,countryCode:'+254',payoutAccountNumber:'+254711111111'})});assert.ifError(renewal.error);ids.records.push(renewal.data);ids.paths.push(await storeAcceptedAgreement(db,renewal.data))
  assert.equal((await agreementHistory(db,app)).length,4);assert.equal((await db.from('nanny_agreement_records').select('accepted_at').eq('id',first).single()).data!.accepted_at,(await db.from('nanny_agreement_records').select('accepted_at').eq('id',first).single()).data!.accepted_at)
  assert.equal((await db.from('nanny_agreement_acceptances').select('accepted_at').eq('application_id',app).single()).data!.accepted_at,'2026-11-24T00:00:00+00:00')
  assert.ok((await db.rpc('accept_nanny_agreement',{p_application:app,p_actor:staff,p_acceptance:applicationAcceptance(completeApplication)})).error)
  assert.ifError((await db.from('nanny_applications').update({national_id_number:'CHANGED'}).eq('id',app)).error);assert.equal((await loadAgreementSummary(db,app))!.current,false)
  assert.ifError((await db.from('nanny_applications').update({national_id_number:'TEST-ID'}).eq('id',app)).error)
  const booking=randomUUID();ids.books.push(booking)
  assert.ifError((await db.from('bookings').insert({id:booking,parent_name:'TEST Family',email:'test@example.test',destination:'TEST Destination',check_in:'2020-01-01',check_out:'2020-01-02',nannies_needed:'3',children_count:'3',total_amount_kes:10001,status:'pending',payment_status:'not_required'})).error)
  const verified=new Date(Date.now()-19*3600000).toISOString()
  for(let slot=1;slot<=3;slot++)assert.ifError((await db.from('booking_assignments').insert({booking_id:booking,slot,nanny_id:ids.nannies[slot-1],response:'accepted',completed_at:verified,completion_report:{summary:'TEST completed report'}})).error)
  const ledger=await db.from('nanny_payouts').select('*').eq('booking_id',booking).order('slot');assert.ifError(ledger.error);assert.equal(ledger.data!.length,3)
  assert.equal(ledger.data!.reduce((s,p)=>s+p.gross_subunit,0),1000100)
  assert.equal(ledger.data!.reduce((s,p)=>s+p.commission_subunit,0),220022)
  assert.equal(ledger.data!.reduce((s,p)=>s+p.nanny_subunit,0),780078)
  for(const p of ledger.data!){const expected=calculateAllocation(1000100,3,p.slot);assert.equal(p.nanny_subunit,expected.nannySubunit);assert.equal(Date.parse(p.due_at)-Date.parse(p.completion_verified_at),86400000);assert.equal(p.status,'pending')}
  const payout=ledger.data![0]
  assert.ifError((await db.from('booking_assignments').update({completed_at:verified}).eq('booking_id',booking).eq('slot',1)).error)
  assert.equal((await db.from('nanny_payouts').select('id').eq('booking_id',booking)).data!.length,3)
  assert.ok((await db.from('booking_assignments').update({completed_at:new Date().toISOString()}).eq('booking_id',booking).eq('slot',1)).error)
  assert.ok((await db.from('bookings').update({commission_bps:null}).eq('id',booking)).error)
  assert.ok((await anon.from('nanny_payouts').select('*')).error)
  assert.ok((await db.rpc('update_nanny_payout',{p_id:payout.id,p_actor:staff,p_action:'paid',p_reference:'TEST-MPESA',p_paid_at:stamp})).error)
  assert.ifError((await db.rpc('update_nanny_payout',{p_id:payout.id,p_actor:owner,p_action:'hold',p_note:'Documented disputed extra work under review.'})).error)
  assert.equal((await db.from('nanny_payouts').select('due_at').eq('id',payout.id).single()).data!.due_at,payout.due_at)
  assert.ok((await db.rpc('update_nanny_payout',{p_id:payout.id,p_actor:owner,p_action:'paid',p_reference:'TEST-MPESA',p_paid_at:stamp})).error)
  assert.ifError((await db.rpc('update_nanny_payout',{p_id:payout.id,p_actor:owner,p_action:'release'})).error)
  const payment={p_id:payout.id,p_actor:owner,p_action:'paid',p_reference:'TEST-MPESA-001',p_paid_at:stamp}
  assert.ifError((await db.rpc('update_nanny_payout',payment)).error);assert.ifError((await db.rpc('update_nanny_payout',payment)).error)
  assert.ok((await db.rpc('update_nanny_payout',{...payment,p_reference:'OVERWRITE'})).error)
  for(let i=0;i<2;i++){const extra={p_booking:booking,p_nanny:ids.nannies[0],p_actor:owner,p_key:randomUUID(),p_gross:333,p_description:'Agreed additional care',p_reference:'TEST-COLLECTED-'+i,p_note:'Client confirmed the extra care was completed.'};const a=await db.rpc('record_paid_booking_extra',extra),b=await db.rpc('record_paid_booking_extra',extra);assert.ifError(a.error);assert.ifError(b.error);assert.equal(a.data,b.data)}
  const added=await db.from('nanny_payouts').select('*').eq('booking_id',booking);assert.ifError(added.error);assert.equal(added.data!.reduce((s,p)=>s+p.commission_subunit,0),Math.round((1000100+666)*.22))
  assert.equal((await db.from('bookings').select('total_amount_kes').eq('id',booking).single()).data!.total_amount_kes,10001)
  const service=randomUUID();ids.care.push(service)
  assert.ifError((await db.from('contact_messages').insert({id:service,name:'TEST Family',email:'test@example.test',message:'TEST specialist service',care_service:'specialist-childcare',care_status:'accepted',accepted_at:stamp,quote_amount_kes:5200})).error)
  const careArgs={p_care:service,p_nanny:ids.nannies[2],p_actor:owner,p_reference:'TEST-SPECIALIST-PAID',p_note:'Client confirmed the specialist service has completed.'}
  assert.ok((await db.rpc('verify_specialist_payout',{...careArgs,p_actor:staff})).error)
  const specialist=await db.rpc('verify_specialist_payout',careArgs);assert.ifError(specialist.error);assert.equal((await db.rpc('verify_specialist_payout',careArgs)).data,specialist.data)
  const specialistRow=(await db.from('nanny_payouts').select('*').eq('id',specialist.data).single()).data!;assert.equal(specialistRow.commission_subunit,114400);assert.equal(specialistRow.nanny_subunit,405600)
  const extraSpecialist={p_care:service,p_nanny:ids.nannies[2],p_actor:owner,p_key:randomUUID(),p_gross:501,p_description:'Agreed extra specialist hour',p_reference:'TEST-SPECIALIST-EXTRA',p_note:'Client confirmed the additional specialist work completed.'}
  const extraCare=await db.rpc('record_paid_specialist_extra',extraSpecialist);assert.ifError(extraCare.error);assert.equal((await db.rpc('record_paid_specialist_extra',extraSpecialist)).data,extraCare.data)
  const serviceRows=(await db.from('nanny_payouts').select('*').eq('care_enquiry_id',service)).data!;assert.equal(serviceRows.reduce((s,p)=>s+p.commission_subunit,0),Math.round((520000+501)*.22))
  assert.ok((await db.from('contact_messages').update({quote_amount_kes:1}).eq('id',service)).error)
  for(let i=0;i<2;i++)assert.ifError((await db.rpc('refresh_nanny_payout_deadlines')).error)
  assert.equal((await db.from('workflow_jobs').select('id').eq('dedupe_key',`nanny-payout:${ledger.data![1].id}:due_soon`)).data!.length,1)
  const legacy=randomUUID();ids.books.push(legacy)
  assert.ifError((await db.from('bookings').insert({id:legacy,parent_name:'Historical family',email:'test@example.test',destination:'TEST historical',check_in:'2019-01-01',check_out:'2019-01-02',nannies_needed:'1',total_amount_kes:1000,status:'pending',commission_bps:null,commercial_terms_version:null,payment_status:'not_required'})).error)
  assert.ifError((await db.from('booking_assignments').insert({booking_id:legacy,slot:1,nanny_id:ids.nannies[0],response:'accepted',completed_at:verified})).error)
  const old=(await db.from('nanny_payouts').select('*').eq('booking_id',legacy).single()).data!;assert.equal(old.status,'review_required');assert.equal(old.nanny_subunit,null);assert.equal(old.due_at,null)
  assert.ifError((await db.rpc('update_nanny_payout',{p_id:old.id,p_actor:owner,p_action:'legacy_review',p_legacy_nanny_subunit:70000,p_note:'Original archived agreement allocated 70% to the nanny.'})).error)
  assert.equal((await db.from('nanny_payouts').select('nanny_subunit,commission_bps').eq('id',old.id).single()).data!.commission_bps,null)
  const csv=payoutCsv(added.data!);assert.match(csv,/Platform commission KES/);assert.match(csv,/TEST-MPESA-001/);assert.ok(!csv.includes('+254711111111'))
 } finally {
  const payouts=await db.from('nanny_payouts').select('id').in('nanny_id',ids.nannies);const pids=(payouts.data||[]).map(p=>p.id)
  if(pids.length){for(const id of pids){await db.from('workflow_jobs').delete().like('dedupe_key',`nanny-payout:${id}:%`);await db.from('workflow_audit').delete().eq('entity_id',id)}await db.from('nanny_payouts').delete().in('id',pids)}
  for(const id of ids.books)await db.from('bookings').delete().eq('id',id)
  for(const id of ids.care)await db.from('contact_messages').delete().eq('id',id)
  if(ids.paths.length)await db.storage.from('nanny-documents').remove(ids.paths)
  for(const id of ids.records)await db.from('workflow_jobs').delete().eq('dedupe_key','agreement-pdf:'+id)
  for(const id of ids.nannies)await db.from('nannies').delete().eq('id',id)
  for(const id of ids.apps){await db.from('nanny_applications').delete().eq('id',id);await db.from('workflow_audit').delete().eq('entity_id',id)}
  for(const id of ids.users){await db.from('staff_access').delete().eq('user_id',id);await db.from('workflow_audit').delete().eq('actor_id',id);await db.auth.admin.deleteUser(id)}
  process.env=env
 }
})
