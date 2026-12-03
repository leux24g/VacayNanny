import {test,expect} from '@playwright/test'
import {enterEmailCode} from './auth'
test('owner can review allocations, record a transfer, and use the ledger on mobile and desktop',async({page},info)=>{
 const row={id:'a0000000-0000-4000-8000-000000000011',booking_id:'11111111-1111-4111-8111-111111111111',care_enquiry_id:null,nanny_id:'22222222-2222-4222-8222-222222222222',slot:1,category:'gold',entry_kind:'booking',description:'Verified assignment · Test destination',collection_reference:null,verification_note:null,gross_subunit:100000,commission_subunit:22000,nanny_subunit:78000,commission_bps:2200,terms_version:'2026-12-03-flat-22',completion_verified_at:new Date(Date.now()-25*3600000).toISOString(),due_at:new Date(Date.now()-3600000).toISOString(),status:'pending',hold_reason:null,paid_at:null as string|null,payment_reference:null as string|null,nannies:{display_name:'Test Nanny',application_id:'66666666-6666-4666-8666-666666666666'},bookings:{total_amount_kes:1000,destination:'Test destination'}}
 await page.route('**/api/admin/nanny-payouts',async route=>{
  if(route.request().method()==='POST'){const body=route.request().postDataJSON();expect(body.action).toBe('paid');expect(body.reference).toBe('TEST-MPESA-123');expect(Date.parse(body.paidAt)).not.toBeNaN();row.status='paid';row.paid_at=body.paidAt;row.payment_reference=body.reference;return route.fulfill({json:{success:true}})}
  return route.fulfill({json:{payouts:[row],nannies:[],care:[]}})
 })
 await page.goto('/login');await enterEmailCode(page,'operator@example.test');await page.getByRole('button',{name:/^Payments/}).click()
 const ledger=page.getByRole('region',{name:'Nanny payout ledger'})
 await expect(ledger.getByRole('heading',{name:'Nanny earnings & payouts'})).toBeVisible()
 await expect(ledger).toContainText('780.00');await expect(ledger).toContainText('220.00');await expect(ledger).toContainText('Overdue')
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:1000});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await ledger.screenshot({path:info.outputPath(`payout-ledger-${width}.png`)})}
 await ledger.getByLabel('Actual bank / M-Pesa transaction reference').fill('TEST-MPESA-123')
 await ledger.getByRole('button',{name:'Save paid',exact:true}).click();await expect(ledger.getByRole('status')).toContainText('Saved.')
 await ledger.getByRole('combobox').first().selectOption('paid');await expect(ledger).toContainText('TEST-MPESA-123');await expect(ledger.getByRole('button',{name:'Save paid',exact:true})).toHaveCount(0)
})
test('operations staff cannot access nanny payout APIs or confidential agreement downloads',async({page})=>{
 await page.request.get('http://127.0.0.1:4748/__owner-fixture?enabled=0')
 try {
  await page.goto('/login');await enterEmailCode(page,'operator@example.test')
  expect((await page.request.get('/api/admin/nanny-payouts')).status()).toBe(403)
  expect((await page.request.post('/api/admin/nanny-payouts',{data:{action:'paid',id:'a0000000-0000-4000-8000-000000000011'}})).status()).toBe(403)
  expect((await page.request.get('/api/admin/applications/66666666-6666-4666-8666-666666666666/agreement')).status()).toBe(403)
 } finally {await page.request.get('http://127.0.0.1:4748/__owner-fixture?enabled=1')}
})
