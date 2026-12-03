import {test,expect} from '@playwright/test'
import {DRAFT_KEY,EMPTY_DRAFT} from '../../lib/application-draft'
import {enterEmailCode} from './auth'
const account='44444444-4444-4444-8444-444444444444'
const saved={...EMPTY_DRAFT,firstName:'Saved',lastName:'Applicant',email:'family@example.test',idNumber:'PRESERVED-ID',step:0,maxStep:3,ref1Name:'Saved Reference',expYears:'5',agreement:{...EMPTY_DRAFT.agreement,payoutMethod:'mpesa',payoutAccountName:'Saved Applicant',payoutAccountNumber:'0712345678',agreementAccepted:true}}
async function seed(page:import('@playwright/test').Page,values:Record<string,unknown>){await page.goto('/become-a-nanny');await page.evaluate(values=>{for(const [key,value]of Object.entries(values))localStorage.setItem(key,JSON.stringify(value))},values);await page.reload()}
async function chooseApplication(page:import('@playwright/test').Page,email='family@example.test'){await page.goto('/login');await page.getByRole('radio',{name:/Nanny Application/}).check();await enterEmailCode(page,email)}

test('a verified account resumes its matching guest draft and documents, including consent and the last visited step',async({page})=>{
 await seed(page,{[DRAFT_KEY]:saved})
 const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYpQAAAAASUVORK5CYII=','base64')
 await page.getByLabel('Upload National ID (front)',{exact:true}).setInputFiles({name:'saved-id.png',mimeType:'image/png',buffer:bytes})
 await expect(page.getByText('Draft saved on this device.',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:/Review & agreement/}).click()
 await chooseApplication(page)
 await expect(page).toHaveURL('/become-a-nanny')
 await expect(page.getByRole('heading',{name:'Review & Submit',exact:true})).toBeVisible()
 await expect(page.getByLabel('Payout account holder name')).toHaveValue('Saved Applicant')
 await expect(page.getByRole('checkbox',{name:/I have read, understood and agree/})).toBeChecked()
 await page.getByRole('button',{name:/About you & identity/}).click()
 await expect(page.locator('#app-first-name')).toHaveValue('Saved')
 await expect(page.locator('#application-detail-2')).toHaveValue('PRESERVED-ID')
 await expect(page.getByText('saved-id.png',{exact:true})).toBeVisible()
 await page.reload();await expect(page.getByText('saved-id.png',{exact:true})).toBeVisible()
 const stored=await page.evaluate(({key,account})=>({guest:localStorage.getItem(key),account:JSON.parse(localStorage.getItem(key+':'+account)||'{}')}),{key:DRAFT_KEY,account})
 expect(stored.guest).toBeNull();expect(stored.account.ref1Name).toBe('Saved Reference')
 await page.goto('/account');await page.getByRole('button',{name:'Sign out',exact:true}).click();await expect(page).toHaveURL('/')
 await page.goto('/become-a-nanny');await expect(page.getByText('saved-id.png',{exact:true})).toHaveCount(0)
 await chooseApplication(page);await expect(page).toHaveURL('/become-a-nanny');await expect(page.locator('#application-detail-2')).toHaveValue('PRESERVED-ID')
 await expect(page.getByText('saved-id.png',{exact:true})).toBeVisible()
})
test('an existing account draft takes priority and a different guest identity is never imported',async({page})=>{
 await seed(page,{[DRAFT_KEY]:{...saved,firstName:'Other person',email:'other@example.test'},[DRAFT_KEY+':'+account]:{...saved,firstName:'Existing account',town:'Saved town'}})
 await chooseApplication(page);await expect(page).toHaveURL('/become-a-nanny')
 await expect(page.locator('#app-first-name')).toHaveValue('Existing account');await expect(page.getByLabel('Town / City')).toHaveValue('Saved town')
 await page.getByLabel('Town / City').fill('Explicit edited town');await page.goto('/contact');await page.goto('/become-a-nanny');await expect(page.getByLabel('Town / City')).toHaveValue('Explicit edited town')
 const guest=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'{}'),DRAFT_KEY);expect(guest.firstName).toBe('Other person')
})
test('a new applicant reaches the form without importing another email’s browser draft',async({page})=>{
 await seed(page,{[DRAFT_KEY]:{...saved,email:'other@example.test'}})
 await chooseApplication(page);await expect(page).toHaveURL('/become-a-nanny')
 await expect(page.locator('#app-email')).toHaveValue('family@example.test');await expect(page.locator('#application-detail-2')).toHaveValue('')
 await expect(page.locator('#app-first-name')).toHaveValue('Test')
})
test('a submitted application opens its existing status and cannot reopen a fresh application form',async({page})=>{
 await chooseApplication(page,'nanny@example.test')
 await expect(page).toHaveURL('/nanny#nanny-onboarding')
 await expect(page.getByRole('heading',{name:'Your application & activation',exact:true})).toBeVisible()
 await page.goto('/become-a-nanny');await expect(page).toHaveURL('/nanny#nanny-onboarding')
 await expect(page.getByRole('region',{name:'Nanny application form'})).toHaveCount(0)
})
test('existing nanny onboarding resumes the linked application rather than creating a second application',async({page})=>{
 await page.request.get('http://127.0.0.1:4748/__legacy-fixture?enabled=1')
 try{await chooseApplication(page,'nanny@example.test');await expect(page).toHaveURL('/nanny/onboarding',{timeout:15000});await expect(page.getByLabel('Email Address')).toHaveValue('nanny@example.test')
 await page.getByLabel('Town / City').fill('Linked draft town');await page.goto('/become-a-nanny');await expect(page).toHaveURL('/nanny/onboarding');await expect(page.getByLabel('Town / City')).toHaveValue('Linked draft town')
 }finally{await page.request.get('http://127.0.0.1:4748/__legacy-fixture?enabled=0')}
})
test('a rejected legacy application returns to its recorded decision instead of reopening onboarding',async({page})=>{
 await page.request.get('http://127.0.0.1:4748/__legacy-fixture?enabled=1&status=rejected')
 try{
  await chooseApplication(page,'nanny@example.test');await expect(page).toHaveURL('/nanny#nanny-onboarding')
  await expect(page.getByRole('link',{name:'Complete my existing nanny onboarding'})).toHaveCount(0)
  await page.goto('/nanny/onboarding');await expect(page).toHaveURL('/nanny#nanny-onboarding')
 }finally{await page.request.get('http://127.0.0.1:4748/__legacy-fixture?enabled=0')}
})
