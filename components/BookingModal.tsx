'use client'

import SpecialistChildcareFields from './SpecialistChildcareFields'
import {EMPTY_SUPPORT,validateSupport,type SpecialistSupport} from '@/lib/specialist-childcare'
import {clientFetch} from '@/lib/client-request'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import DatePicker from './DatePicker'
import DestinationField from './DestinationField'
import { todayInNairobi, nextCareDate } from '@/lib/booking-validation'
import { createSupabaseBrowser } from '@/lib/supabase/browser'
import { parseCareType, quoteBooking, quoteSummary } from '@/lib/booking'
import { useSiteCatalog } from '@/components/SiteCatalogProvider'
import { quoteRatesFromCatalog, tierOptionLabel } from '@/lib/catalog'
import { formatKes } from '@/lib/constants'
import { useDestinationNames } from '@/lib/useDestinationNames'
import type { CareType } from '@/lib/types'
import styles from './BookingModal.module.css'

export type BookingDefaults = {
  childcarePath?: 'standard' | 'specialist'
  destination?: string
  checkIn?: string
  checkOut?: string
  children?: string
  tier?: string
  nannyId?: string
  nannyName?: string
  infantCare?: boolean
  dailyRateKes?: number
}

export default function BookingModal({
  open,
  onClose,
  defaults,
  destinations,
}: {
  open: boolean
  onClose: () => void
  defaults?: BookingDefaults
  destinations?: string[]
}) {
  const placeNames = useDestinationNames(destinations)
  const site = useSiteCatalog()
  const rates = quoteRatesFromCatalog(site)
  const careOptions = site.care.length
    ? site.care
    : [
        {
          code: 'standard' as const,
          label: `Standard (${site.policies.standardShiftHours} hours)`,
          hours: site.policies.standardShiftHours,
          multiplier: 1,
          hint: 'Daytime shift included in the daily rate.',
          sortOrder: 0,
          isActive: true,
        },
      ]
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    destination: defaults?.destination || '',
    checkIn: defaults?.checkIn || '',
    checkOut: defaults?.checkOut || '',
    children: defaults?.children || '',
    youngestAge: '',
    nanniesNeeded: '1',
    tier: defaults?.tier || '',
    careType: 'standard' as CareType,
    infantCare: Boolean(defaults?.infantCare),
    notes: '',
    addonCodes: [] as string[],
  })
  const [childcarePath,setChildcarePath]=useState<'standard'|'specialist'>(defaults?.childcarePath||'standard')
  const [support,setSupport]=useState<SpecialistSupport>({...EMPTY_SUPPORT})
  const [childrenAges,setChildrenAges]=useState('')
  const requestKey=useRef('')
  useEffect(()=>{if(open)requestKey.current=''},[open])
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle')
  const [error, setError] = useState('')
  const [trackingPath, setTrackingPath] = useState('')
  const dialogRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const dialog = dialogRef.current
    dialog?.querySelector<HTMLElement>('button, input')?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // Let the browser dismiss an expanded select before its parent dialog.
        if (CSS.supports('selector(select:open)') && dialog?.querySelector('select:open')) return
        event.preventDefault()
        onClose()
      }
      if (event.key !== 'Tab' || !dialog) return
      const elements = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href],button:not(:disabled),input,select,textarea',
        ),
      ).filter((el) => el.offsetParent !== null)
      const first = elements[0],
        last = elements.at(-1)
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = overflow
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [open, onClose])
  const defaultsKey = open
    ? [
        defaults?.childcarePath || 'standard',
        defaults?.destination || '',
        defaults?.checkIn || '',
        defaults?.checkOut || '',
        defaults?.tier || '',
        defaults?.infantCare ? '1' : '0',
      ].join('\0')
    : ''
  const [appliedDefaults, setAppliedDefaults] = useState(defaultsKey)
  if (appliedDefaults !== defaultsKey) {
    setAppliedDefaults(defaultsKey)
    if (defaultsKey) {
      setChildcarePath(defaults?.childcarePath||'standard')
      setStatus('idle')
      setError('')
      setTrackingPath('')
      setForm((f) => ({
        ...f,
        destination: defaults?.destination || f.destination,
        checkIn: defaults?.checkIn || f.checkIn,
        checkOut: defaults?.checkOut || f.checkOut,
        tier: defaults?.tier || f.tier,
        infantCare: Boolean(defaults?.infantCare) || f.infantCare,
        youngestAge: f.youngestAge || (defaults?.infantCare ? 'Under 1 year' : ''),
      }))
    }
  }

  // Prefill name/email/phone from the logged-in user's profile when the modal opens.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    async function loadProfile() {
      try {
        const supabase = createSupabaseBrowser()
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (!user || cancelled) return
        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name, email, phone')
          .eq('id', user.id)
          .maybeSingle()
        if (cancelled) return
        setForm((f) => ({
          ...f,
          name:
            f.name ||
            String(profile?.full_name || user.user_metadata?.full_name || '').trim(),
          email: f.email || String(profile?.email || user.email || '').trim(),
          phone: f.phone || String(profile?.phone || '').trim(),
        }))
      } catch {
        // Silent fail: leave fields empty so the user can type manually.
      }
    }
    loadProfile()
    return () => {
      cancelled = true
    }
  }, [open])

  function change(
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) {
    const { name, value } = e.target
    setForm((f) => ({
      ...f,
      [name]: name === 'careType' ? parseCareType(value) : value,
    }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const supportError=childcarePath==='specialist'?validateSupport(support):null
    if(supportError){setError(supportError);setStatus('error');return}
    requestKey.current ||= crypto.randomUUID()
    setStatus('loading')
    setError('')
    try {
      const res = await clientFetch('/api/booking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingFlowVersion:2,
          requestKey:requestKey.current,
          childcarePath,
          support:childcarePath==='specialist'?support:undefined,
          childrenAges,
          parentName: form.name,
          email: form.email,
          phone: form.phone,
          destination: form.destination.trim(),
          checkIn: form.checkIn,
          checkOut: form.checkOut,
          childrenCount: form.children,
          youngestAge: form.youngestAge,
          nanniesNeeded: form.nanniesNeeded,
          tier: form.tier,
          careType: form.careType,
          infantCare: form.infantCare,
          notes: form.notes,
          // An unlisted location needs coverage review before a nanny is proposed.
          nannyId: placeNames.includes(form.destination.trim()) ? defaults?.nannyId : undefined,
          addonCodes: form.addonCodes,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(json.error || 'Something went wrong. Please try again.')
        if(json.trackingPath)setTrackingPath(json.trackingPath)
        setStatus('error')
        return
      }
      setStatus('done')
      setTrackingPath(json.trackingPath || '')
    } catch {
      setError('Network error. Please try again.')
      setStatus('error')
    }
  }

  if (!open) return null
  return (
    <div
      className="modal-bg on"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="modal"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Request a nanny"
        style={{ maxWidth: 560, maxHeight: '90dvh', overflowY: 'auto' }}
      >
        <button className="modal-x" onClick={onClose} aria-label="Close booking form">
          ✕
        </button>
        {status === 'done' ? (
          <div style={{ textAlign: 'center', padding: '2rem 0' }}>
            <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>✓</div>
            <h2
              style={{
                fontFamily: 'Playfair Display, serif',
                color: 'var(--deep)',
                marginBottom: '0.5rem',
              }}
            >
              Request Received
            </h2>
            <p style={{ color: 'rgba(23,50,77,0.5)', fontSize: '0.9rem' }}>
              We&apos;ll review your request and email {form.email} with the next steps.
              Your booking is confirmed after you and your nanny accept the match. Payment
              follows before care starts.
            </p>
            <div className="booking-actions">
              {trackingPath && (
                <Link href={trackingPath} className="btn-coral">
                  Continue as a guest
                </Link>
              )}
              <Link href="/signup" className="btn-ghost">
                Create an account to track your booking
              </Link>
            </div>
            <button
              className="btn-ghost"
              style={{ marginTop: '1.5rem' }}
              onClick={onClose}
            >
              Close
            </button>
          </div>
        ) : (
          <>
            <h2>Book a nanny</h2><div className="booking-actions" aria-label="Childcare booking path"><button type="button" className={childcarePath==='standard'?'btn-coral':'btn-ghost'} aria-pressed={childcarePath==='standard'} onClick={()=>setChildcarePath('standard')}>Standard childcare</button><button type="button" className={childcarePath==='specialist'?'btn-coral':'btn-ghost'} aria-pressed={childcarePath==='specialist'} onClick={()=>setChildcarePath('specialist')}>Specialist childcare</button></div>
            <p className="modal-sub">
              {defaults?.nannyName
                ? `Request ${defaults.nannyName}. We’ll review availability and share the next steps by email.`
                : "Fill in your details and we'll match you with the perfect nanny."}
            </p>
            <form className="mform" onSubmit={submit}>
              <div className="mrow">
                <div className="mfield">
                  <label htmlFor="booking-name">Full Name</label>
                  <input
                    id="booking-name"
                    name="name"
                    required
                    value={form.name}
                    onChange={change}
                    placeholder="Jane Smith"
                  />
                </div>
                <div className="mfield">
                  <label htmlFor="booking-email">Email</label>
                  <input
                    id="booking-email"
                    name="email"
                    type="email"
                    required
                    value={form.email}
                    onChange={change}
                    placeholder="jane@email.com"
                  />
                </div>
              </div>
              <div className="mrow">
                <div className="mfield">
                  <label htmlFor="booking-phone">Phone / WhatsApp</label>
                  <input
                    id="booking-phone"
                    name="phone"
                    required
                    value={form.phone}
                    onChange={change}
                    placeholder="+254 796 930 612"
                  />
                </div>
                <div className="mfield">
                  <label htmlFor="booking-destination">Destination</label>
                  <DestinationField
                    id="booking-destination"
                    name="destination"
                    options={placeNames}
                    placeholder="Select destination"
                    required
                    value={form.destination}
                    onValueChange={destination => setForm(current => ({...current, destination}))}
                  />
                </div>
              </div>
              <div className="mrow">
                <div className="mfield">
                  <label htmlFor="booking-checkIn">Check-in Date</label>
                  <DatePicker
                    id="booking-checkIn"
                    name="checkIn"
                    calendarLabel="check-in date"
                    min={todayInNairobi()}
                    required
                    value={form.checkIn}
                    onValueChange={checkIn => setForm(current => ({...current, checkIn, checkOut: current.checkOut <= checkIn ? '' : current.checkOut}))}
                  />
                </div>
                <div className="mfield">
                  <label htmlFor="booking-checkOut">Check-out Date</label>
                  <DatePicker
                    id="booking-checkOut"
                    name="checkOut"
                    calendarLabel="check-out date"
                    required
                    min={nextCareDate(form.checkIn || todayInNairobi())}
                    value={form.checkOut}
                    onValueChange={checkOut => setForm(current => ({...current, checkOut}))}
                  />
                </div>
              </div>
              <div className="mrow">
                <div className="mfield">
                  <label htmlFor="booking-children">Number of Children</label>
                  <select
                    id="booking-children"
                    name="children"
                    required
                    value={form.children}
                    onChange={change}
                  >
                    <option value="">Select</option>
                    {Array.from({ length: 12 }, (_, index) => (
                      <option key={index + 1}>{index + 1}</option>
                    ))}
                  </select>
                </div>
                <div className="mfield">
                  <label htmlFor="booking-youngestAge">Youngest child&apos;s age</label>
                  <select
                    id="booking-youngestAge"
                    name="youngestAge"
                    value={form.youngestAge}
                    onChange={change}
                  >
                    <option value="">Select</option>
                    <option>Under 1 year</option>
                    <option>1–2 years</option>
                    <option>3–5 years</option>
                    <option>6–10 years</option>
                    <option>11+ years</option>
                  </select>
                </div>
              </div>
              <div className="mrow">
                <div className="mfield">
                  <label htmlFor="booking-nanniesNeeded">Nannies needed</label>
                  <select
                    id="booking-nanniesNeeded"
                    name="nanniesNeeded"
                    value={form.nanniesNeeded}
                    onChange={change}
                  >
                    {Array.from({ length: site.policies.maxNannies }, (_, index) => {
                      const count = String(index + 1)
                      return (
                        <option key={count} value={count}>
                          {count === '1' ? '1 nanny' : `${count} nannies`}
                        </option>
                      )
                    })}
                  </select>
                </div>
                {childcarePath==='standard' && <div className="mfield">
                  <label htmlFor="booking-tier">Nanny Tier</label>
                  <select
                    id="booking-tier"
                    name="tier"
                    value={form.tier}
                    onChange={change}
                  >
                    <option value="">Any tier</option>
                    {site.tiers.map((tier) => (
                      <option key={tier.code} value={tier.code}>
                        {tierOptionLabel(tier)}
                      </option>
                    ))}
                  </select>
                </div>}
              </div>
              {childcarePath==='standard' && <><div className="mfield" style={{ marginBottom: '1rem' }}>
                <label htmlFor="booking-careType">Care package</label>
                <select
                  id="booking-careType"
                  name="careType"
                  value={form.careType}
                  onChange={change}
                >
                  {careOptions.map((care) => (
                    <option key={care.code} value={care.code}>
                      {care.label}
                    </option>
                  ))}
                </select>
                <p className="modal-hint">
                  {careOptions.find((care) => care.code === form.careType)?.hint}
                </p>
              </div>
              {site.addons.some((addon) => addon.pricingMode === 'flat') && (
                <fieldset className={styles.addons}>
                  <legend>Add-ons</legend>
                  <div className={styles.addonOptions}>
                    {site.addons
                      .filter((addon) => addon.pricingMode === 'flat' && addon.amountKes)
                      .map((addon) => (
                        <label
                          className={styles.choice}
                          key={addon.code}
                        >
                          <input
                            type="checkbox"
                            checked={form.addonCodes.includes(addon.code)}
                            onChange={(e) =>
                              setForm((current) => ({
                                ...current,
                                addonCodes: e.target.checked
                                  ? [...current.addonCodes, addon.code]
                                  : current.addonCodes.filter(
                                      (code) => code !== addon.code,
                                    ),
                              }))
                            }
                          />
                          <span>{addon.name} <span className={styles.price}>(+{formatKes(addon.amountKes || 0)})</span></span>
                        </label>
                      ))}
                  </div>
                </fieldset>
              )}
              <label className={`${styles.choice} ${styles.infantChoice}`}>
                <input
                  type="checkbox"
                  checked={form.infantCare}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      infantCare: e.target.checked,
                      youngestAge:
                        e.target.checked && !f.youngestAge
                          ? 'Under 1 year'
                          : f.youngestAge,
                    }))
                  }
                />
                <span>Infant care required (newborn / under 1 year)</span>
              </label>
              </>}
              <div className="mfield"><label htmlFor="booking-ages">Children’s ages (one per child, separated by commas)</label><input id="booking-ages" required value={childrenAges} onChange={e=>setChildrenAges(e.target.value)} placeholder="For example: 6, 3"/></div>
              {childcarePath==='specialist'&&<SpecialistChildcareFields value={support} onChange={setSupport}/>}
              <div className="quote-line">
                {childcarePath==='specialist'?'Assessment required. We will share a care plan and quote before confirming care.':form.checkIn && form.checkOut
                  ? quoteSummary(
                      quoteBooking({
                        checkIn: form.checkIn,
                        checkOut: form.checkOut,
                        careType: parseCareType(form.careType),
                        tier: form.tier,
                        nanniesNeeded: form.nanniesNeeded,
                        dailyRateKes: form.tier === defaults?.tier ? defaults?.dailyRateKes : null,
                        rates,
                        addonCodes: form.addonCodes,
                        maxNannies: site.policies.maxNannies,
                        strictRates: site.source === 'database',
                      }),
                      parseCareType(form.careType),
                      careOptions.find((care) => care.code === form.careType)?.label,
                    )
                  : 'Pick dates to see the estimate.'}
              </div>
              <div className="mfield" style={{ marginBottom: '1rem' }}>
                <label htmlFor="booking-notes">Special Requests / Notes</label>
                <input
                  id="booking-notes"
                  name="notes"
                  value={form.notes}
                  onChange={change}
                  placeholder="Allergies, sleep schedules, special needs…"
                />
              </div>
              {status === 'error' && (
                <p
                  style={{
                    color: '#9b2525',
                    fontSize: '0.82rem',
                    marginBottom: '0.7rem',
                  }}
                >
                  {error}{trackingPath&&<> <Link href={trackingPath}>Review saved request</Link></>}
                </p>
              )}
              <button className="msubmit" type="submit" disabled={status === 'loading'}>
                {status === 'loading' ? 'Sending…' : childcarePath==='specialist'?'Request specialist assessment →':'Request My Nanny →'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
