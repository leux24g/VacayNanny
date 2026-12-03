import { test, expect } from '@playwright/test'
import { DRAFT_KEY, EMPTY_DRAFT } from '../../lib/application-draft'
import { enterEmailCode } from './auth'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(({ key, draft }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(draft)) }, {
    key: DRAFT_KEY, draft: { ...EMPTY_DRAFT, firstName: 'Time', lastName: 'Applicant', email: 'time@example.test', step: 2, maxStep: 3 },
  })
  await page.goto('/become-a-nanny')
})

test('choosing minutes applies AM/PM immediately, closes the picker and returns focus', async ({ page }) => {
  const hours = page.getByRole('group', { name: 'Working Hours', exact: true })
  const earliest = hours.getByRole('button', { name: /^Earliest Start Time/ })
  await earliest.click()
  const picker = page.getByRole('dialog', { name: 'Choose earliest start time' })
  await picker.getByRole('button', { name: 'PM', exact: true }).click()
  await picker.getByLabel('Hour', { exact: true }).selectOption('12')
  await picker.getByLabel('Minutes', { exact: true }).selectOption('00')
  await expect(picker).toHaveCount(0); await expect(earliest).toHaveText('12:00 PM'); await expect(earliest).toBeFocused()
  await earliest.click()
  await picker.getByRole('button', { name: 'AM', exact: true }).click()
  await picker.getByLabel('Minutes', { exact: true }).selectOption('00')
  await expect(earliest).toHaveText('12:00 AM'); await expect(picker).toHaveCount(0)
  await earliest.click(); await picker.getByLabel('Hour', { exact: true }).selectOption('7'); await page.keyboard.press('Escape')
  await expect(earliest).toHaveText('12:00 AM'); await expect(earliest).toBeFocused()
})

test('Anytime disables both fields, survives navigation and restores prior times when unchecked', async ({ page }) => {
  const hours = page.getByRole('group', { name: 'Working Hours', exact: true })
  const earliest = hours.getByRole('button', { name: /^Earliest Start Time/ }), latest = hours.getByRole('button', { name: /^Latest End Time/ })
  await earliest.click(); await page.getByRole('dialog').getByLabel('Minutes').selectOption('15')
  await latest.click(); await page.getByRole('dialog').getByLabel('Minutes').selectOption('45')
  await expect(earliest).toHaveText('8:15 AM'); await expect(latest).toHaveText('5:45 PM')
  await hours.getByRole('checkbox', { name: 'Anytime', exact: true }).check()
  await expect(earliest).toBeDisabled(); await expect(latest).toBeDisabled(); await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: /Review & agreement/ }).click()
  await expect(page.locator('.review-row').filter({ has: page.getByText('Working Hours', { exact: true }) })).toContainText('Anytime')
  await page.reload(); await page.getByRole('button', { name: /References & availability/ }).click()
  await expect(hours.getByRole('checkbox', { name: 'Anytime', exact: true })).toBeChecked()
  await expect(earliest).toBeDisabled()
  await hours.getByRole('checkbox', { name: 'Anytime', exact: true }).uncheck()
  await expect(earliest).toBeEnabled(); await expect(earliest).toHaveText('8:15 AM')
  await expect(latest).toBeEnabled(); await expect(latest).toHaveText('5:45 PM')
})

test('working hours and its popup stay usable on small screens', async ({ page }, info) => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const hours = page.getByRole('group', { name: 'Working Hours', exact: true })
    await hours.scrollIntoViewIfNeeded()
    await hours.screenshot({ path: info.outputPath(`working-hours-${width}.png`) })
    await hours.getByRole('button', { name: /^Earliest Start Time/ }).click()
    const picker = page.getByRole('dialog', { name: 'Choose earliest start time' })
    await expect(picker.getByLabel('Minutes')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const bounds = await picker.boundingBox(); expect(bounds!.x).toBeGreaterThanOrEqual(0); expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width)
    await picker.screenshot({ path: info.outputPath(`time-picker-${width}.png`) })
    await page.keyboard.press('Escape')
  }
})

test('requested-detail updates use the same controls and submit Anytime without specific hours', async ({ page }) => {
  const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  const fixture = 'http://127.0.0.1:4748/rest/v1/rpc/review_nanny_application'
  await page.request.post(fixture, { data: { p_id: id, p_changes: { status: 'changes_requested', review_feedback: 'Please update availability.' } } })
  try {
    await page.route('**/api/nanny/application', route => route.fulfill({ json: route.request().method() === 'GET'
      ? { application: { id, full_name: 'Test Nanny', earliest_start: '08:15', latest_end: '17:45', working_hours_anytime: false }, references: [{ full_name: 'Reference One', phone: '0712345678' }, { full_name: 'Reference Two', phone: '0712345679' }] }
      : { success: true } }))
    await page.goto('/login'); await enterEmailCode(page, 'nanny@example.test'); await expect(page).toHaveURL('/nanny')
    await page.getByRole('button', { name: 'Update requested details', exact: true }).click()
    const hours = page.getByRole('group', { name: 'Working Hours', exact: true })
    await expect(hours.getByRole('button', { name: /^Earliest Start Time/ })).toHaveText('8:15 AM')
    await hours.getByRole('checkbox', { name: 'Anytime', exact: true }).check()
    await expect(hours.getByRole('button', { name: /^Earliest Start Time/ })).toBeDisabled()
    const submission = page.waitForRequest(request => request.url().endsWith('/api/nanny/application') && request.method() === 'PATCH')
    await page.getByRole('button', { name: 'Submit updates for review', exact: true }).click()
    const changes = (await submission).postDataJSON().changes
    expect(changes.working_hours_anytime).toBe(true); expect(changes.earliest_start).toBeNull(); expect(changes.latest_end).toBeNull()
  } finally { await page.request.post(fixture, { data: { p_id: id, p_changes: { status: 'approved', review_feedback: null } } }) }
})
