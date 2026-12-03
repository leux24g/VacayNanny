import {test,expect} from '@playwright/test'
import {enterEmailCode} from './auth'
test('general administrators have no financial or team workspace and owner-only APIs reject access',async({page})=>{
 await page.request.get('http://127.0.0.1:4748/__owner-fixture?enabled=0')
 try{
  await page.goto('/login');await enterEmailCode(page,'operator@example.test');await expect(page).toHaveURL('/admin')
  await expect(page.getByRole('button',{name:'Overview',exact:true})).toBeVisible()
  await expect(page.getByRole('button',{name:/^Payments/})).toHaveCount(0)
  await expect(page.getByRole('region',{name:'Bank payouts'})).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText('Payout 123456')
  await expect(page.getByRole('button',{name:/^Accounts/})).toHaveCount(0)
  expect((await page.request.get('/api/admin/team')).status()).toBe(403)
  expect((await page.request.get('/api/account/payments/11111111-1111-4111-8111-111111111111/receipt')).status()).toBe(403)
  await page.getByRole('navigation',{name:'Operations'}).getByRole('button',{name:/^Bookings/}).click();await expect(page.locator('.ops-content')).not.toContainText('KES 4,400')
 }finally{await page.request.get('http://127.0.0.1:4748/__owner-fixture?enabled=1')}
})
test('verification checks show success and retain selections after a full reload',async({page})=>{
 await page.goto('/login');await enterEmailCode(page,'operator@example.test');await expect(page).toHaveURL('/admin');await page.goto('/admin/applications/66666666-6666-4666-8666-666666666666')
 const check=page.getByRole('checkbox',{name:'ID and identity selfie verified'});await check.check()
 await expect(page.getByRole('checkbox',{name:'Interview completed'})).toHaveCount(0)
 await page.getByRole('button',{name:'Save verification checks',exact:true}).click();await expect(page.getByRole('status')).toContainText('Verification checks saved')
 await page.reload();await expect(check).toBeChecked()
})
test('taken and resolved follow-ups persist and move into the resolved filter after refresh',async({page})=>{
 await page.goto('/login');await enterEmailCode(page,'operator@example.test');await page.getByRole('button',{name:/^Follow-ups/}).click()
 await page.getByRole('button',{name:'Take follow-up',exact:true}).first().click();await expect(page.getByRole('status')).toContainText('Follow-up saved')
 await page.getByRole('button',{name:'In progress',exact:true}).click();await expect(page.getByText('Synthetic replacement deadline follow-up.',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Mark resolved',exact:true}).click();await expect(page.getByText('Synthetic replacement deadline follow-up.',{exact:true})).toHaveCount(0)
 await page.reload();await page.getByRole('button',{name:/^Follow-ups/}).click();await page.getByRole('button',{name:'Resolved',exact:true}).last().click();await expect(page.getByText('Synthetic replacement deadline follow-up.',{exact:true})).toBeVisible()
})
test('one booking interface collects specialist support conditionally, preserves shared details and avoids a made-up price',async({page})=>{
 await page.goto('/book?path=specialist');const modal=page.getByRole('dialog',{name:'Request a nanny'})
 await expect(modal.getByRole('button',{name:'Specialist childcare',exact:true})).toHaveAttribute('aria-pressed','true')
 await modal.locator('#booking-name').fill('TEST RECORD family');await modal.locator('#booking-email').fill('synthetic@example.test');await modal.locator('#booking-phone').fill('+254700000000')
 await modal.getByLabel('Destination',{exact:true}).selectOption('Diani');await modal.locator('#booking-checkIn').fill('2027-06-10');await modal.locator('#booking-checkOut').fill('2027-06-12')
 await modal.locator('[name="children"]').selectOption('1');await modal.getByLabel('Children’s ages (one per child, separated by commas)',{exact:true}).fill('6')
 await modal.getByRole('checkbox',{name:'ADHD',exact:true}).check();await modal.getByLabel('What assistance does your child need?',{exact:true}).fill('Help with predictable routines and transitions')
 await expect(modal.getByLabel('Mobility and physical support (state none if not needed)',{exact:true})).toHaveCount(0)
 await modal.getByLabel('Communication preferences and support',{exact:true}).fill('Clear short instructions')
 await modal.getByLabel('Emergency instructions and existing care plan (state none if not applicable)',{exact:true}).fill('No additional instructions')
 await expect(modal.locator('.quote-line')).toContainText('Assessment required');await expect(modal.getByLabel('Nanny Tier',{exact:true})).toHaveCount(0)
 let payload:Record<string,unknown>|undefined
 await page.route('**/api/booking',async route=>{payload=route.request().postDataJSON();await route.fulfill({status:200,json:{success:true,assessmentRequired:true,trackingPath:'/care-enquiries/test'}})})
 await modal.getByRole('button',{name:'Standard childcare',exact:true}).click();await expect(modal.locator('#booking-name')).toHaveValue('TEST RECORD family')
 await modal.getByRole('button',{name:'Specialist childcare',exact:true}).click();await modal.getByRole('button',{name:'Request specialist assessment',exact:false}).click()
 await expect.poll(()=>payload).toMatchObject({childcarePath:'specialist',destination:'Diani',checkIn:'2027-06-10',checkOut:'2027-06-12',childrenAges:'6',support:{needs:['ADHD']}})
})
test('existing registration gets a clear sign-in message and preserves the email',async({page})=>{
 await page.goto('/signup');await page.getByLabel('Full name',{exact:true}).fill('TEST Operator');await page.getByLabel('Email',{exact:true}).fill('operator@example.test');await page.getByLabel('New password',{exact:true}).fill('local-review-password');await page.getByRole('button',{name:'Create account',exact:true}).click()
 await expect(page.locator('.field-error-msg[role="alert"]')).toContainText('This email address already has an account. Please sign in instead.')
 await expect(page.locator('.field-error-msg[role="alert"]').getByRole('link',{name:'Sign in instead'})).toHaveAttribute('href','/login')
 await expect(page.getByLabel('Email',{exact:true})).toHaveValue('operator@example.test')
})

test.afterEach(async({request})=>{await request.get('http://127.0.0.1:4748/__reset-ops-fixture')})

test('official replies keep the draft and idempotency key on failure and show attributable history after queuing',async({page})=>{
 let sent=false,firstKey='',attempt=0
 await page.route('**/api/admin/inbox/**/replies',async route=>{
  if(route.request().method()==='GET'){await route.fulfill({json:{sender:'VacayNanny <vacaynannybookings@gmail.com>',replies:sent?[{id:'reply',subject:'Re: Enquiry',body:'We can help with your requested care.',created_at:new Date().toISOString(),administrator:'Test Operator',deliveryStatus:'Queued'}]:[]}});return}
  const payload=route.request().postDataJSON();attempt++
  if(attempt===1){firstKey=payload.requestKey;await route.fulfill({status:503,json:{error:'Temporary delivery queue outage. Please retry.'}})}else{expect(payload.requestKey).toBe(firstKey);sent=true;await route.fulfill({json:{success:true,message:'Reply queued from the official VacayNanny mailbox.'}})}
 })
 await page.goto('/login');await enterEmailCode(page,'operator@example.test');await expect(page).toHaveURL('/admin');await page.getByRole('navigation',{name:'Operations'}).getByRole('button',{name:/^Inbox/}).click()
 await page.getByRole('button',{name:'Reply by email',exact:true}).first().click();const composer=page.getByRole('region',{name:'Official reply',exact:true})
 await composer.getByRole('textbox',{name:'Reply',exact:true}).fill('We can help with your requested care.');await composer.getByRole('button',{name:'Send official reply',exact:true}).click()
 await expect(composer.getByRole('alert')).toContainText('Temporary delivery queue outage');await expect(composer.getByRole('textbox',{name:'Reply',exact:true})).toHaveValue('We can help with your requested care.')
 await composer.getByRole('button',{name:'Send official reply',exact:true}).click();await expect(composer.getByRole('status')).toContainText('Reply queued');await expect(composer.getByText('We can help with your requested care.',{exact:true})).toBeVisible();await expect(composer.getByRole('textbox',{name:'Reply',exact:true})).toHaveValue('')
})
test('an invited family account can reach its invitation after sign-in without gaining admin access prematurely',async({page})=>{
 const path='/admin/invitations/accept?token='+'a'.repeat(64)
 await page.goto(path);await expect(page.getByRole('link',{name:'Create an account',exact:true})).toHaveAttribute('href','/signup?next='+encodeURIComponent(path))
 await page.getByRole('link',{name:'Sign in',exact:true}).last().click();await enterEmailCode(page,'family@example.test');await expect(page).toHaveURL(path)
 await expect(page.getByRole('button',{name:'Accept team invitation',exact:true})).toBeVisible()
 await page.route('**/api/admin/invitations/accept',route=>route.fulfill({status:409,json:{error:'This invitation belongs to another verified email.'}}))
 await page.getByRole('button',{name:'Accept team invitation',exact:true}).click();await expect(page.locator('.field-error-msg[role="alert"]')).toContainText('another verified email')
})
