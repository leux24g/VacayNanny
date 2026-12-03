import { test } from 'node:test'
import assert from 'node:assert/strict'
import { timeParts, timeValue, formatTime, workingHoursError, workingHoursRecord, workingHoursSummary } from '../lib/working-hours'
import { EMPTY_DRAFT, parseNannyDraft } from '../lib/application-draft'

test('12-hour choices preserve every minute and distinguish midnight from noon', () => {
  for (let hour = 0; hour < 24; hour++) for (let minute = 0; minute < 60; minute++) {
    const original = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
    const parts = timeParts(original)!
    assert.equal(timeValue(parts.hour, parts.minute, parts.period), original)
  }
  assert.equal(formatTime('00:00'), '12:00 AM'); assert.equal(formatTime('12:00'), '12:00 PM')
  assert.equal(formatTime('23:59'), '11:59 PM'); assert.equal(timeParts('24:00'), null)
  assert.throws(() => timeValue('0', '00', 'AM')); assert.throws(() => timeValue('8', '60', 'PM'))
})
test('Anytime overrides conflicting values; unchecked times are validated without rejecting overnight availability', () => {
  assert.deepEqual(workingHoursRecord(true, '08:00', '17:00'), { working_hours_anytime: true, earliest_start: null, latest_end: null })
  assert.equal(workingHoursError(true, 'invalid', 'invalid'), null)
  assert.equal(workingHoursError(false, '19:00', '06:00'), null)
  assert.equal(workingHoursError(undefined, '', null), null)
  assert.ok(workingHoursError('true', '08:00', '17:00'))
  assert.ok(workingHoursError(false, '25:00', '17:00'))
  assert.ok(workingHoursError(false, '08:00', { time: '17:00' }))
  assert.equal(workingHoursSummary(true, '08:00', '17:00'), 'Anytime')
  assert.equal(workingHoursSummary(false, '08:15', '17:45'), '8:15 AM to 5:45 PM')
})
test('Anytime and previous specific hours survive draft reloads, while older drafts remain compatible', () => {
  const draft = { ...EMPTY_DRAFT, workingHoursAnytime: true, earliestStart: '08:15', latestEnd: '17:45' }
  assert.deepEqual(parseNannyDraft(JSON.stringify(draft)), draft)
  assert.equal(parseNannyDraft(JSON.stringify({ earliestStart: '08:00', latestEnd: '17:00' })).workingHoursAnytime, false)
})
