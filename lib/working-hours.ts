export type TimePeriod = 'AM' | 'PM'

export function timeParts(value: string | null | undefined) {
  if (!value || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null
  const hour = Number(value.slice(0, 2))
  return { hour: String(hour % 12 || 12), minute: value.slice(3), period: (hour >= 12 ? 'PM' : 'AM') as TimePeriod }
}

export function timeValue(hour: string, minute: string, period: TimePeriod) {
  if (!/^(?:[1-9]|1[0-2])$/.test(hour) || !/^[0-5]\d$/.test(minute) || !['AM', 'PM'].includes(period))
    throw new Error('Choose a valid hour, minute and AM or PM.')
  return `${String(Number(hour) % 12 + (period === 'PM' ? 12 : 0)).padStart(2, '0')}:${minute}`
}

export function formatTime(value: string | null | undefined) {
  const parts = timeParts(value)
  return parts ? `${parts.hour}:${parts.minute} ${parts.period}` : value || ''
}

export function workingHoursSummary(anytime: boolean | undefined, earliest?: string | null, latest?: string | null) {
  if (anytime) return 'Anytime'
  if (earliest && latest) return `${formatTime(earliest)} to ${formatTime(latest)}`
  if (earliest) return `From ${formatTime(earliest)}`
  if (latest) return `Until ${formatTime(latest)}`
  return 'Not provided'
}

export function workingHoursError(anytime: unknown, earliest: unknown, latest: unknown): string | null {
  if (anytime !== undefined && typeof anytime !== 'boolean') return 'Choose a valid Anytime option.'
  if (anytime === true) return null
  for (const [value, label] of [[earliest, 'earliest start'], [latest, 'latest end']]) {
    if (value !== null && value !== undefined && value !== '' && (typeof value !== 'string' || !timeParts(value)))
      return `Choose a valid ${label} time.`
  }
  return null
}

export function workingHoursRecord(anytime: boolean, earliest?: unknown, latest?: unknown) {
  return { working_hours_anytime: anytime, earliest_start: !anytime && typeof earliest === 'string' && earliest ? earliest : null, latest_end: !anytime && typeof latest === 'string' && latest ? latest : null }
}
