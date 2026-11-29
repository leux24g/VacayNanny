import { eachCareDate } from './booking'
import { publicTier } from './safeguarding'
import type { Nanny } from './types'

export function validIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T12:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}
export function todayInNairobi(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}
export function validateCareDates(
  checkIn: unknown,
  checkOut: unknown,
  allowPast = false,
): string | null {
  if (!validIsoDate(checkIn) || !validIsoDate(checkOut))
    return 'Choose valid check-in and check-out dates.'
  if (checkOut <= checkIn) return 'Check-out must be later than check-in.'
  if (!allowPast && checkIn < todayInNairobi())
    return 'Care dates must be today or later.'
  if ((Date.parse(checkOut) - Date.parse(checkIn)) / 86400000 > 366)
    return 'Care requests can cover up to one year.'
  return null
}
export function nannyWorksDates(
  nanny: Pick<Nanny, 'available_days'>,
  checkIn: string,
  checkOut: string,
) {
  if (validateCareDates(checkIn, checkOut, true)) return false
  const days = new Set(nanny.available_days)
  return eachCareDate(checkIn, checkOut).every((date) =>
    days.has(
      new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(
        new Date(`${date}T12:00:00Z`),
      ),
    ),
  )
}
export function childCapacity(nanny: Pick<Nanny, 'tier' | 'safeguarding_completed_at'>) {
  const tier = publicTier(nanny)
  return tier === 'gold' ? 4 : tier === 'silver' ? 3 : 2
}
export function requiredCapacity(children: unknown, nannies: unknown) {
  const count = Number(children),
    carers = Number(nannies)
  return Number.isInteger(count) && count > 0 && Number.isInteger(carers) && carers > 0
    ? Math.ceil(count / carers)
    : null
}

/** A date-only increment, independent of browser/server time zones. */
export function nextCareDate(date: string): string {
  if (!validIsoDate(date)) return ''
  return new Date(Date.parse(date + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10)
}

export function parseChildrenAges(value:unknown,count:number):number[]|null {
 if(typeof value!=='string')return null
 const parts=value.split(',').map(s=>s.trim())
 if(parts.length!==count||parts.some(s=>!/^\d{1,2}(?:\.\d{1,2})?$/.test(s)))return null
 const ages=parts.map(Number)
 return ages.every(age=>age>=0&&age<18)?ages:null
}
export function youngestAgeLabel(ages:number[]) {
 const age=Math.min(...ages)
 return age<1?'Under 1 year':age<3?'1–2 years':age<6?'3–5 years':age<10?'6–9 years':age<15?'10–14 years':'15–17 years'
}
