import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EMPTY_DRAFT,parseNannyDraft} from '../lib/application-draft'
test('draft restores visited sections and preserves details when a new consent version is introduced',()=>{
 const saved={...EMPTY_DRAFT,firstName:'Synthetic',lastName:'Applicant',step:0,maxStep:3,idNumber:'TEST-ID',kraPin:'TEST-KRA',languages:['English'],bio:'Saved childcare biography',expYears:'5',ref1Name:'Reference One',ref2Name:'Reference Two',availDays:['Monday'],agreement:{...EMPTY_DRAFT.agreement,payoutMethod:'mpesa',payoutAccountNumber:'0712345678',agreementAccepted:true}}
 assert.deepEqual(parseNannyDraft(JSON.stringify(saved)),saved)
 const next=parseNannyDraft(JSON.stringify({...saved,agreement:{...saved.agreement,agreementVersion:'old'},signature:{witnessName:'Legacy'}}))
 assert.equal(next.agreement.agreementAccepted,false);assert.equal(next.idNumber,saved.idNumber);assert.equal(next.agreement.payoutAccountNumber,'0712345678');assert.equal('signature' in next,false)
 assert.equal(parseNannyDraft('{bad').step,0);assert.equal(parseNannyDraft(JSON.stringify({step:100})).step,3);assert.equal('password' in parseNannyDraft(JSON.stringify({password:'do not save'})),false)
})
