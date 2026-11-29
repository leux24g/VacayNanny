import {test} from 'node:test'
import assert from 'node:assert/strict'
import {operationalRecord,isWorkspaceOwner} from '../lib/admin-permissions'
import {nextCareDate,validateCareDates} from '../lib/booking-validation'
import {nightsOfCare} from '../lib/booking'
import {EMPTY_SUPPORT,supportQuestions,validateSupport} from '../lib/specialist-childcare'
import {publicationStatus,applicationStatusLabel} from '../lib/application-status'
import {loadOpsTasks} from '../lib/ops-tasks'
import type {SupabaseClient} from '@supabase/supabase-js'

test('operational responses remove nested financial records while the owner retains the original data',()=>{
 const data={id:'booking',total_amount_kes:4400,payment_status:'paid',assignments:[{nanny:'Name',payout_amount:3000}],customer:{email:'example@example.test'},guest_access_token_hash:'private'}
 assert.deepEqual(operationalRecord(data,false),{id:'booking',assignments:[{nanny:'Name'}],customer:{email:'example@example.test'}})
 assert.equal(operationalRecord(data,true),data)
 assert.equal(isWorkspaceOwner({role:'admin',is_owner:false}),false)
 assert.equal(isWorkspaceOwner({role:'parent',is_owner:true}),false)
})
test('new care requests reject equal dates and count month/year and leap-day transitions consistently',()=>{
 for(const [start,end,days] of [['2027-12-31','2028-01-01',1],['2028-02-28','2028-03-01',2],['2027-06-30','2027-07-02',2]] as const){assert.equal(validateCareDates(start,end),null);assert.equal(nightsOfCare(start,end),days)}
 assert.match(validateCareDates('2027-12-31','2027-12-31')||'',/later than/)
 assert.equal(nextCareDate('2027-12-31'),'2028-01-01');assert.equal(nextCareDate('2028-02-28'),'2028-02-29')
})
test('specialist questions distinguish cerebral palsy, developmental delays and seizure support',()=>{
 assert.deepEqual(supportQuestions(['Cerebral palsy']),{mobility:true,communication:false,equipment:true})
 assert.deepEqual(supportQuestions(['Developmental delays']),{mobility:false,communication:true,equipment:false})
 const support={...EMPTY_SUPPORT,needs:['ADHD'],assistance:'Help with transitions and routines',communication:'Short clear instructions',emergency:'No additional instructions'}
 assert.equal(validateSupport(support),null)
 assert.match(validateSupport({...support,feedingRequired:true})||'',/feeding/)
 assert.match(validateSupport({...support,communication:42})||'',/valid support/)
 assert.match(validateSupport({...support,needs:['Cerebral palsy']})||'',/mobility/)
})
test('status words distinguish publication from review and suspension',()=>{
 assert.equal(publicationStatus({is_active:true,is_suspended:false}).label,'LIVE')
 assert.equal(publicationStatus({is_active:true,is_suspended:true}).label,'SUSPENDED')
 assert.equal(publicationStatus({is_active:false,review_status:'changes_requested'}).label,'REQUIRES REVIEW')
 assert.equal(applicationStatusLabel('approved'),'Approved: pending activation')
})

test('older unresolved follow-ups stay visible beyond database page limits and recent resolutions',async()=>{
 const open=Array.from({length:401},(_,i)=>({id:`open-${i}`,status:'open'}))
 const resolved=Array.from({length:700},(_,i)=>({id:`resolved-${i}`,status:'resolved'}))
 const pages:number[]=[]
 const db={from:()=>({
  select(){return this},in(){return this},eq(){return this},order(){return this},
  async range(start:number,end:number){pages.push(start);return {data:open.slice(start,end+1),error:null}},
  async limit(count:number){return {data:resolved.slice(0,count),error:null}},
 })} as unknown as SupabaseClient
 const rows=await loadOpsTasks(db)
 assert.deepEqual(pages,[0,200,400]);assert.equal(rows.length,601)
 assert.equal(rows[0].id,'open-0');assert.equal(rows[400].id,'open-400')
})
