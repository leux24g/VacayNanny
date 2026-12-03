import {test} from 'node:test'
import assert from 'node:assert/strict'
import {calculateAllocation} from '../lib/commercial-terms'
import {quoteBooking} from '../lib/booking'
import {payoutCsv} from '../lib/nanny-payouts'
test('commission includes standard, additional-day, extended, overnight and paid addon value without a booking fee',()=>{
 for(const tier of ['bronze','silver','gold'] as const)for(const careType of ['standard','extended','overnight'] as const){
  const quote=quoteBooking({tier,careType,checkIn:'2026-12-01',checkOut:'2026-12-04',nanniesNeeded:'1',rates:{tierRates:{bronze:2200,silver:3200,gold:5200},careMultipliers:{standard:1,extended:1.5,overnight:2},addons:[{code:'meal-prep',amountKes:500}]},addonCodes:['meal-prep']})
  assert.equal(quote.addonTotal,500)
  assert.equal(quote.total,quote.dailyRate*3*quote.multiplier+500)
  const split=calculateAllocation(quote.total*100)
  assert.equal(split.commissionSubunit,Math.round(quote.total*100*.22));assert.equal(split.nannySubunit,quote.total*100-split.commissionSubunit)
 }
})
test('multi-nanny allocations reconcile every cent, including small amounts and large safe integers',()=>{
 for(const gross of [0,1,2,3,7,99,333,1000100,Number.MAX_SAFE_INTEGER])for(const count of [1,2,3]){
  const rows=Array.from({length:count},(_,i)=>calculateAllocation(gross,count,i+1))
  assert.equal(rows.reduce((s,r)=>s+r.grossSubunit,0),gross)
  assert.equal(rows.reduce((s,r)=>s+r.commissionSubunit,0),rows[0].commissionTotal)
  assert.equal(rows.reduce((s,r)=>s+r.nannySubunit,0),rows[0].nannyTotal)
  assert.ok(rows.every(r=>r.nannySubunit>=0))
 }
 for(const args of [[-1,1,1],[1,0,1],[1,2,3],[1.5,1,1]])assert.throws(()=>calculateAllocation(...args as [number,number,number]))
})
test('financial exports neutralize spreadsheet formulas and retain decimal amounts without payout account numbers',()=>{
 const row={id:'TEST',description:'=DANGEROUS()',gross_subunit:333,commission_subunit:73,nanny_subunit:260,nannies:{display_name:'+SUM(1,2)'},status:'pending'} as unknown as Parameters<typeof payoutCsv>[0][number]
 const csv=payoutCsv([row]);assert.match(csv,/'=DANGEROUS/);assert.match(csv,/'\+SUM/);assert.match(csv,/"3.33"/);assert.match(csv,/"2.6"/)
})
