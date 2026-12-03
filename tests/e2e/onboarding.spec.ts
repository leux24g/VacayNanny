import { test, expect } from '@playwright/test'
import { EMPTY_DRAFT, DRAFT_KEY } from '../../lib/application-draft'
import { enterEmailCode } from './auth'

test('selecting nanny opens the application and reuses details already entered at signup', async ({ page }) => {
  await page.goto('/signup')
  await page.getByLabel('Full name', { exact: true }).fill('Draft Applicant')
  await page.getByLabel('Email', { exact: true }).fill('draft@example.test')
  await page.getByRole('radio', { name: /Nanny/ }).click()
  await expect(page).toHaveURL('/become-a-nanny', { timeout: 15000 })
  await expect(page.locator('#app-first-name')).toHaveValue('Draft')
  await expect(page.locator('#app-last-name')).toHaveValue('Applicant')
  await expect(page.locator('#app-email')).toHaveValue('draft@example.test')
  await page.goto('/signup?role=nanny')
  await expect(page).toHaveURL('/become-a-nanny')
  await expect(page.locator('#app-email')).toHaveValue('draft@example.test')
})

test('application answers, visited sections, agreement details and files survive navigation and reload', async ({ page }) => {
  await page.addInitScript(({ key, draft }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(draft)) }, {
    key: DRAFT_KEY, draft: { ...EMPTY_DRAFT, firstName: 'Draft', lastName: 'Applicant', email: 'draft@example.test', maxStep: 3 },
  })
  await page.goto('/become-a-nanny')
  await expect(page.getByText('Draft saved on this device.', { exact: true })).toBeVisible()
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYpQAAAAASUVORK5CYII=', 'base64')
  await page.locator('input[type=file]').first().setInputFiles({ name: 'saved-identity.png', mimeType: 'image/png', buffer: bytes })
  await expect(page.getByText('saved-identity.png', { exact: true })).toBeVisible()
  await page.locator('#application-detail-2').fill('TEST-SAVED-ID')
  await page.getByRole('button', { name: /Experience & checks/ }).click()
  await page.getByLabel('Years of Childcare Experience').selectOption('5')
  await page.getByRole('button', { name: /References & availability/ }).click()
  await page.locator('#application-detail-6').fill('Saved Reference')
  await page.getByRole('button', { name: /Review & agreement/ }).click()
  await page.getByLabel('Full legal name to confirm acceptance').fill('Draft Applicant')
  await page.getByLabel('Payout method', { exact: true }).selectOption('mpesa')
  await page.getByLabel('Payout account holder name').fill('Draft Applicant')
  await page.getByLabel('M-Pesa number').fill('0712345678')
  await page.getByText('Read the full agreement', { exact: true }).click()
  await expect(page.getByLabel('Full nanny agreement')).toBeVisible()
  await page.goto('/nanny-agreement')
  await page.getByRole('link', { name: 'Return to your application' }).click()
  await expect(page.getByLabel('Payout account holder name')).toHaveValue('Draft Applicant')
  await expect(page.getByLabel('M-Pesa number')).toHaveValue('0712345678')
  await page.getByRole('button', { name: /About you & identity/ }).click()
  await page.reload()
  await expect(page.locator('#application-detail-2')).toHaveValue('TEST-SAVED-ID')
  await expect(page.getByText('saved-identity.png', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Experience & checks/ }).click()
  await expect(page.getByLabel('Years of Childcare Experience')).toHaveValue('5')
  await page.getByRole('button', { name: /References & availability/ }).click()
  await expect(page.locator('#application-detail-6')).toHaveValue('Saved Reference')
  await page.getByRole('button', { name: /Review & agreement/ }).click()
  await expect(page.getByLabel('Full legal name to confirm acceptance')).toHaveValue('Draft Applicant')
})

test('light fields remain readable in dark mode and browser autofill', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  for (const path of ['/signup', '/become-a-nanny']) {
    await page.goto(path)
    const inputs = path === '/signup' ? ['#auth-name', '#auth-email'] : ['#app-first-name', '#app-email']
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('DOM.enable')
    const { root } = await cdp.send('DOM.getDocument')
    for (const selector of inputs) {
      await expect(page.locator(selector)).toHaveCSS('color', 'rgb(23, 50, 77)')
      await expect(page.locator(selector)).toHaveCSS('color-scheme', 'light')
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector })
      await cdp.send('CSS.enable')
      await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['autofill'] })
      const style = await page.locator(selector).evaluate(el => ({ fill: getComputedStyle(el).webkitTextFillColor, shadow: getComputedStyle(el).boxShadow }))
      expect(style.fill).toBe('rgb(23, 50, 77)')
      expect(style.shadow).not.toContain('11, 24, 34')
    }
    await cdp.detach()
  }
})

test('online agreement signatures retain a failed submission and submit without a file picker', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.request.get('http://127.0.0.1:4748/__online-agreement-fixture?enabled=1')
  try {
    await page.goto('/login')
    await enterEmailCode(page, 'nanny@example.test')
    const form = page.locator('form.online-signature')
    await expect(form).toBeVisible()
    await expect(form.locator('input[type=file]')).toHaveCount(0)
    await form.getByLabel('Type your full legal name to sign', { exact: true }).fill('Test Nanny')
    await form.getByLabel('Witness full name', { exact: true }).fill('Independent Witness')
    await form.getByLabel('Witness: type your full name to sign', { exact: true }).fill('Independent Witness')
    await form.getByRole('checkbox', { name: /I have read and accept/ }).check()
    await form.getByRole('checkbox', { name: /Witness: I personally witnessed/ }).check()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await form.screenshot({ path: info.outputPath('online-agreement-mobile.png') })
    let attempts = 0
    await page.route('**/api/nanny/agreement/signed', route => {
      const body = route.request().postDataJSON()
      expect(body.signerName).toBe('Test Nanny')
      expect(body.witnessConsent).toBe(true)
      return route.fulfill(++attempts === 1 ? { status: 503, json: { error: 'Temporary issue: retry your signature.' } } : { json: { success: true } })
    })
    await form.getByRole('button', { name: 'Sign and submit agreement' }).click()
    await expect(form.getByRole('alert')).toContainText('Temporary issue')
    await page.reload()
    await expect(form.getByLabel('Witness full name', { exact: true })).toHaveValue('Independent Witness')
    await form.getByRole('button', { name: 'Sign and submit agreement' }).click()
    await expect(form.getByRole('status').filter({ hasText: 'signed online and submitted' })).toBeVisible()
  } finally {
    await page.request.get('http://127.0.0.1:4748/__online-agreement-fixture?enabled=0')
  }
})
