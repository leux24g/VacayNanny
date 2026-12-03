import {test} from 'node:test'
import assert from 'node:assert/strict'
import {applicationIssues,validateApplication} from '../lib/application-validation'
import {applicationIssue,mergeApplicationIssues,readApplicationIssues} from '../lib/application-issues'
import {nannyApplicationPayload} from '../lib/application-payload'
import {EMPTY_DRAFT,parseNannyDraft} from '../lib/application-draft'
import {applicationAcceptance} from '../lib/nanny-onboarding'
import {completeApplication} from './fixtures/application'
const files=['photo','id_front','id_back','selfie']
test('every application error identifies the affected field and its step',()=>{
 const issues=applicationIssues({firstName:'',lastName:'',fullName:''},[],new Date('2026-12-03T09:00:00Z'))
 for(const [field,step] of [['firstName',0],['lastName',0],['photo',0],['cogcStatus',1],['experienceYears',1],['ref1Phone',2],['availableDays',2],['agreementAccepted',3],['consentAccuracy',3]] as const)assert.equal(issues.find(i=>i.field===field)?.step,step,field)
 assert.equal(new Set(issues.map(i=>i.field)).size,issues.length)
})
test('the existing personal-information name is the only agreement identity; obsolete signature fields are discarded',()=>{
 const draft=parseNannyDraft(JSON.stringify({...EMPTY_DRAFT,firstName:'Caroline',lastName:'Wanjiku Maina',agreement:{...EMPTY_DRAFT.agreement,payoutMethod:'mpesa',payoutAccountName:'Caroline Wanjiku Maina',payoutAccountNumber:'0725306832',agreementAccepted:true,agreementSignerName:'Wrong legacy name'},signature:{signerName:'Another name',witnessName:'Unneeded witness'}}))
 assert.equal('agreementSignerName' in draft.agreement,false);assert.equal('signature' in draft,false)
 const payload=nannyApplicationPayload(draft)
 assert.equal(payload.fullName,'Caroline Wanjiku Maina');assert.equal('agreementSignerName' in payload,false)
 const body={...completeApplication,...payload,dateOfBirth:'1990-01-01',phone:'0725306832',email:'caroline@example.test',gender:'Female',county:'Nairobi',town:'Nairobi',nationalIdNumber:'TEST-ID',cogcStatus:'no',languages:['English'],experienceYears:'4',ageGroups:['Toddlers'],services:['General childcare'],ref1Name:'Reference One',ref1Relationship:'Former Employer',ref1Phone:'0712345678',ref2Name:'Reference Two',ref2Relationship:'Former Employer',ref2Phone:'0722345678',availableDays:['Monday'],willingToTravel:'local',consentBackground:true,consentTerms:true,consentAccuracy:true}
 assert.deepEqual(validateApplication(body,files),[])
 const key=process.env.NOTIFICATION_ENCRYPTION_KEY;process.env.NOTIFICATION_ENCRYPTION_KEY='application-identity-test-only'
 try{const accepted=applicationAcceptance({...body,agreementSignerName:'Must be ignored',acceptedAt:'2000-01-01'});assert.equal(accepted.signer_name,'Caroline Wanjiku Maina');assert.equal('accepted_at' in accepted,false);assert.equal(accepted.consent_accepted,true)}finally{if(key===undefined)delete process.env.NOTIFICATION_ENCRYPTION_KEY;else process.env.NOTIFICATION_ENCRYPTION_KEY=key}
})
test('correcting one field removes its issue without clearing unresolved errors or changing draft data',()=>{
 const before={...completeApplication,email:'invalid',ref1Phone:'123',agreementAccepted:false}
 const corrected={...before,email:'valid@example.test'}
 assert.ok(applicationIssues(before,files).some(i=>i.field==='email'))
 const issues=applicationIssues(corrected,files);assert.ok(!issues.some(i=>i.field==='email'));assert.ok(issues.some(i=>i.field==='ref1Phone'));assert.ok(issues.some(i=>i.field==='agreementAccepted'))
 assert.equal(before.email,'invalid')
})
test('equivalent reference numbers and emails flag both affected fields',()=>{
 const issues=applicationIssues({...completeApplication,ref1Phone:'0712345678',ref2Phone:'+254712345678',ref1Email:'One@example.test',ref2Email:' one@EXAMPLE.test '},files)
 for(const field of ['ref1Phone','ref2Phone','ref1Email','ref2Email'])assert.ok(issues.some(i=>i.field===field),field)
})
test('Anytime overrides stale hours and conditional clearance requirements identify their upload field',()=>{
 const body={...completeApplication,workingHoursAnytime:false,earliestStart:'24:00',cogcStatus:'yes',cogcDate:'2099-01-01'}
 assert.ok(applicationIssues(body,files).some(i=>i.field==='workingHours'))
 assert.ok(applicationIssues(body,files).some(i=>i.field==='cogc'))
 assert.ok(applicationIssues(body,files).some(i=>i.field==='cogcDate'))
 assert.ok(!applicationIssues({...body,workingHoursAnytime:true,cogcStatus:'no'},files).some(i=>['workingHours','cogc','cogcDate'].includes(i.field)))
})
test('server field issues use the canonical section and safely reject unknown targets',()=>{
 const parsed=readApplicationIssues([{field:'email',step:3,message:'Check your email.'},{field:'not-a-field',message:'Ignore.'}])
 assert.deepEqual(parsed,[applicationIssue('email','Check your email.')])
 assert.equal(mergeApplicationIssues(parsed,[applicationIssue('email','Second error')]).length,1)
})
