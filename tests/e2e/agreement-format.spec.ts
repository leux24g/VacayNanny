import {test,expect} from '@playwright/test'
import {DRAFT_KEY,EMPTY_DRAFT} from '../../lib/application-draft'

test('online agreement reflects the supplied palette, typography and document layout on phones and desktop',async({page},info)=>{
 await page.goto('/nanny-agreement')
 const document=page.getByLabel('Full nanny agreement'),about=document.getByRole('complementary',{name:'ABOUT THIS AGREEMENT'}),activation=document.getByRole('complementary',{name:'MARKETPLACE ACTIVATION'})
 await expect(document).toHaveCSS('background-color','rgb(255, 255, 255)')
 await expect(about).toHaveCSS('background-color','rgb(248, 238, 233)')
 await expect(about).toHaveCSS('border-left-color','rgb(232, 111, 78)')
 await expect(activation).toHaveCSS('background-color','rgb(234, 243, 238)')
 await expect(activation).toHaveCSS('border-left-color','rgb(57, 118, 93)')
 await expect(document.getByRole('heading',{name:'1. Purpose, Scope And Marketplace Relationship',exact:true})).toHaveCSS('color','rgb(25, 54, 83)')
 await expect(document.getByRole('heading').first()).toHaveCSS('font-weight','700')
 await expect(document.getByText('A holiday that feels like a holiday.',{exact:true})).toBeVisible()
 await expect(document.getByRole('table',{name:'Commission across approved tiers'})).toContainText('78%')
 await expect(document.getByRole('columnheader',{name:'VacayNanny commission'})).toHaveCSS('background-color','rgb(25, 54, 83)')
 for(const width of [320,390,768,1440]){
  await page.setViewportSize({width,height:1000});await page.evaluate(()=>window.document.fonts.ready)
  expect(await page.evaluate(()=>window.document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await document.evaluate(el=>window.scrollTo({top:el.getBoundingClientRect().top+window.scrollY-100,behavior:'instant'}));await page.screenshot({path:info.outputPath(`agreement-reference-${width}.png`)})
 }
})
test('the agreement remains fully readable and consent fillable inside the application at narrow widths',async({page},info)=>{
 await page.addInitScript(({key,draft})=>localStorage.setItem(key,JSON.stringify(draft)),{key:DRAFT_KEY,draft:{...EMPTY_DRAFT,firstName:'Format',lastName:'Applicant',email:'format@example.test',step:3,maxStep:3}})
 await page.setViewportSize({width:320,height:1000});await page.goto('/become-a-nanny')
 const document=page.getByLabel('Full nanny agreement')
 await expect(document.getByRole('complementary',{name:'ONLINE CONSENT RECORD'})).toBeVisible()
 await expect(page.getByRole('checkbox',{name:/I have read, understood and agree/})).toBeEnabled()
 const font=await document.evaluate(el=>getComputedStyle(el).fontFamily)
 expect(await document.getByRole('heading').first().evaluate(el=>getComputedStyle(el).fontFamily)).toBe(font)
 expect(await page.evaluate(()=>window.document.documentElement.scrollWidth<=innerWidth)).toBe(true)
 await document.getByRole('table').scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath('application-commission-table-320.png')})
 await page.getByLabel('Payout method',{exact:true}).selectOption('mpesa')
 await page.getByLabel('Payout account holder name').fill('Format Applicant')
 await page.getByLabel('M-Pesa number').fill('0712345678')
 await page.getByRole('checkbox',{name:/I have read, understood and agree/}).check()
 await expect(page.getByRole('checkbox',{name:/I have read, understood and agree/})).toBeChecked()
})
