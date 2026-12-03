'use client'
import WorkingHoursFields from './WorkingHoursFields'
import { workingHoursSummary } from '@/lib/working-hours'

import {clientFetch} from '@/lib/client-request'

import { createSupabaseBrowser } from '@/lib/supabase/browser'
import {applicationIssues} from '@/lib/application-validation'
import {APPLICATION_UPLOAD_FIELDS,applicationIssue,mergeApplicationIssues,readApplicationIssues,type ApplicationField,type ApplicationIssue} from '@/lib/application-issues'
import {nannyApplicationPayload} from '@/lib/application-payload'
import {ApplicationField as ValidatedField,ApplicationValidationContext,ApplicationErrorSummary,useApplicationControl,validationControlProps} from './ApplicationValidation'
import { multipleChildrenLabel } from '@/lib/application-docs'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import BrandLogo from '@/components/BrandLogo'
import DatePicker from '@/components/DatePicker'
import { birthDateLimit } from '@/lib/date-fields'
import { todayInNairobi } from '@/lib/booking-validation'
import ImageSlideshow from '@/components/ImageSlideshow'
import { applicationSlides } from '@/lib/marketing-slides'
import CareIcon from '@/components/CareIcon'
import styles from '@/app/become-a-nanny/Application.module.css'
import { APPLICATION_FILE_MAX_BYTES } from '@/lib/application-files'
import { APPLY_EXTRA_DESTINATIONS, mergeDestinationChoices } from '@/lib/destinations'
import { useDestinationNames } from '@/lib/useDestinationNames'
import NannyAgreementFields from '@/components/NannyAgreementFields'
import { DRAFT_KEY, EMPTY_DRAFT, type NannyDraft } from '@/lib/application-draft'
import { useNannyDraft, useDraftFiles } from '@/lib/use-nanny-draft'
import EmailOtpForm from '@/components/EmailOtpForm'
import type { AgreementFields } from '@/lib/nanny-agreement-rules'

/* ── Country codes ── */
const COUNTRY_CODES = [
  { flag: '🇰🇪', code: '+254', label: 'Kenya' },
  { flag: '🇺🇬', code: '+256', label: 'Uganda' },
  { flag: '🇹🇿', code: '+255', label: 'Tanzania' },
  { flag: '🇷🇼', code: '+250', label: 'Rwanda' },
  { flag: '🇬🇧', code: '+44', label: 'UK' },
  { flag: '🇺🇸', code: '+1', label: 'USA' },
]

/* ── Steps config ── */
const STEPS = ['About you & identity', 'Experience & checks', 'References & availability', 'Review & agreement']

/* ── Checkbox group helper ── */
function CheckItem({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  const control=useApplicationControl()
  return (
    <label className={`check-item${checked ? ' checked' : ''}`}>
      <input
        {...control}
        className={styles.checkNative}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span aria-hidden="true" className={`check-box${checked ? ' checked' : ''}`}>
        {checked ? '✓' : ''}
      </span>
      <span className="check-label">{label}</span>
    </label>
  )
}

/* ── Radio card helper ── */
function RadioCard({
  label,
  selected,
  onClick,
}: {
  label: string
  selected: boolean
  onClick: () => void
}) {
  const control=useApplicationControl()
  return (
    <button {...control} type="button" aria-pressed={selected} className={`radio-card${selected ? ' selected' : ''}`} onClick={onClick}>
      <div className={`radio-dot${selected ? ' selected' : ''}`} />
      <span className="radio-label">{label}</span>
    </button>
  )
}

/* ── Phone input with country code ── */
function PhoneInput({
  value,
  onChange,
  countryCode,
  onCodeChange,
  id,
}: {
  value: string
  onChange: (v: string) => void
  countryCode: string
  onCodeChange: (c: string) => void
  id?: string
}) {
  const control=useApplicationControl()
  return (
    <div className="phone-wrap">
      <select className="country-code-btn" aria-label={id ? `${id} country calling code` : 'Country calling code'} value={countryCode} onChange={event => onCodeChange(event.target.value)} style={{maxWidth:115,minWidth:85,border:0,borderRight:'1px solid #17324d22',background:'transparent',padding:'12px 6px'}}>
        {COUNTRY_CODES.map(country=><option key={country.code} value={country.code}>{country.flag} {country.code}</option>)}
      </select>
      <input {...control} id={id} type="tel" value={value} onChange={event=>onChange(event.target.value)} autoComplete="tel-national" maxLength={20} placeholder="7xx xxx xxx" style={{background:'transparent',border:'none',borderRadius:'0 10px 10px 0',flex:1,minWidth:0}} />
    </div>
  )
}

/* ── Upload box ── */
function UploadBox({
  label,
  hint,
  name,
  onFile,
  selectedFile,
}: {
  label: string
  hint?: string
  name: string
  selectedFile?: File
  onFile: (name: string, file: File | null) => boolean | void
}) {
  const input=useRef<HTMLInputElement>(null)
  const control=useApplicationControl()
  const filename = selectedFile?.name || ''
  return (
    <div className={`upload-box${filename ? ' uploaded' : ''}`}>
      <input
        {...control}
        ref={input}
        type="file"
        aria-label={label}
        accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,image/*"
        onChange={(e) => {
          const file = e.target.files?.[0] || null
          if (file && file.size > APPLICATION_FILE_MAX_BYTES) {
            e.currentTarget.value = ''
            onFile(name, file)
            return
          }
          const accepted = onFile(name, file)
          if (accepted === false) {
            e.currentTarget.value = ''
            return
          }
        }}
      />
      <div className="upload-icon">{filename ? '✅' : '📁'}</div>
      <p>{filename || label}</p>
      {hint && <span>{hint}</span>}
      {selectedFile&&<button type="button" className={styles.removeUpload} onClick={()=>{onFile(name,null);if(input.current)input.current.value=''}}>Remove selected file</button>}
    </div>
  )
}

/* ── Main component ── */
export default function NannyApplicationForm({existingApplicationId,initialContact,accountId}:{existingApplicationId?:string;initialContact?:Partial<NannyDraft>;accountId?:string}) {
  const formPanel = useRef<HTMLDivElement>(null)
  const submissionKey = useRef<string>(globalThis.crypto?.randomUUID?.() || '')
  const draftKey = existingApplicationId ? `${DRAFT_KEY}:${existingApplicationId}` : accountId ? `${DRAFT_KEY}:${accountId}` : DRAFT_KEY
  const { draft, updateDraft, saveStatus, clearDraft } = useNannyDraft(draftKey, initialContact)
  const { files, setFile, filesReady, filesSaving, filesError, clearFiles } = useDraftFiles(draftKey)
  const { firstName, lastName, dob, gender, phone, email, county, town, step } = draft
  const previousStep = useRef(step)
  function patchDraft(partial: Partial<NannyDraft>) {
    updateDraft(current => ({ ...current, ...partial, submissionKey: current.submissionKey || submissionKey.current }))
  }
  const setFirstName = (value: string) => patchDraft({ firstName: value })
  const setLastName = (value: string) => patchDraft({ lastName: value })
  const setDob = (value: string) => patchDraft({ dob: value })
  const setGender = (value: string) => patchDraft({ gender: value })
  const setPhone = (value: string) => patchDraft({ phone: value })
  const setEmail = (value: string) => patchDraft({ email: value })
  const setCounty = (value: string) => patchDraft({ county: value })
  const setTown = (value: string) => patchDraft({ town: value })
  const setStep = (value: number) => patchDraft({ step: value, maxStep: Math.max(value, draft.maxStep) })

  const submitted = draft.submitted
  const setSubmitted = (value: boolean) => patchDraft({ submitted: value })
  const [submitting, setSubmitting] = useState(false)
  const [uploadProgress, setUploadProgress] = useState('')
  const [errors,setErrors]=useState<string[]>([])
  const [validationDate]=useState(()=>new Date())
  const [validatedSteps,setValidatedSteps]=useState([false,false,false,false])
  const [uploadProblems,setUploadProblems]=useState<Partial<Record<ApplicationField,string>>>({})
  const [serverIssues,setServerIssues]=useState<Array<ApplicationIssue & {snapshot:string}>>([])
  const [focusRequest,setFocusRequest]=useState<{field:ApplicationField;sequence:number}|null>(null)

  function scrollToForm() {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (window.matchMedia('(min-width: 981px)').matches) {
      formPanel.current?.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' })
    } else {
      document
        .getElementById('application-form')
        ?.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'start' })
    }
  }

  useEffect(() => {
    if (previousStep.current === step) return
    previousStep.current = step
    if(focusRequest)return
    scrollToForm()
    formPanel.current
      ?.querySelector<HTMLElement>('.step-header h2')
      ?.focus({ preventScroll: true })
  }, [step,focusRequest])

  const { countryCode, languages, bio, idNumber, kraPin, cogcStatus, cogcDate, expYears, ageGroups, services, certifications, swimming, cooking, tutoring, driving, specialNeeds, ref1Name, ref1Rel, ref1Employer, ref1Phone, ref1Email, ref1Contact, ref2Name, ref2Rel, ref2Employer, ref2Phone, ref2Email, ref2Contact, availDays, earliestStart, latestEnd, willingTravel, prefLocations, comfortPets, comfortMultiple, consent1, consent2, consent3, agreement } = draft
  const setCountryCode = (value: string) => patchDraft({ countryCode: value })
  const setLanguages = (value: string[]) => patchDraft({ languages: value })
  const setBio = (value: string) => patchDraft({ bio: value })
  const setIdNumber = (value: string) => patchDraft({ idNumber: value })
  const setKraPin = (value: string) => patchDraft({ kraPin: value })
  const setCogcStatus = (value: string) => patchDraft({ cogcStatus: value })
  const setCogcDate = (value: string) => patchDraft({ cogcDate: value })
  const setExpYears = (value: string) => patchDraft({ expYears: value })
  const setAgeGroups = (value: string[]) => patchDraft({ ageGroups: value })
  const setServices = (value: string[]) => patchDraft({ services: value })
  const setCertifications = (value: string[]) => patchDraft({ certifications: value })
  const setSwimming = (value: string) => patchDraft({ swimming: value })
  const setCooking = (value: string) => patchDraft({ cooking: value })
  const setTutoring = (value: string) => patchDraft({ tutoring: value })
  const setDriving = (value: string) => patchDraft({ driving: value })
  const setSpecialNeeds = (value: string) => patchDraft({ specialNeeds: value })
  const setRef1Name = (value: string) => patchDraft({ ref1Name: value })
  const setRef1Rel = (value: string) => patchDraft({ ref1Rel: value })
  const setRef1Employer = (value: string) => patchDraft({ ref1Employer: value })
  const setRef1Phone = (value: string) => patchDraft({ ref1Phone: value })
  const setRef1Email = (value: string) => patchDraft({ ref1Email: value })
  const setRef1Contact = (value: string) => patchDraft({ ref1Contact: value })
  const setRef2Name = (value: string) => patchDraft({ ref2Name: value })
  const setRef2Rel = (value: string) => patchDraft({ ref2Rel: value })
  const setRef2Employer = (value: string) => patchDraft({ ref2Employer: value })
  const setRef2Phone = (value: string) => patchDraft({ ref2Phone: value })
  const setRef2Email = (value: string) => patchDraft({ ref2Email: value })
  const setRef2Contact = (value: string) => patchDraft({ ref2Contact: value })
  const setAvailDays = (value: string[]) => patchDraft({ availDays: value })
  const setWillingTravel = (value: string) => patchDraft({ willingTravel: value })
  const setPrefLocations = (value: string[]) => patchDraft({ prefLocations: value })
  const setComfortPets = (value: string) => patchDraft({ comfortPets: value })
  const setComfortMultiple = (value: string) => patchDraft({ comfortMultiple: value })
  const setConsent1 = (value: boolean) => patchDraft({ consent1: value })
  const setConsent2 = (value: boolean) => patchDraft({ consent2: value })
  const setConsent3 = (value: boolean) => patchDraft({ consent3: value })
  const setAgreement = (value: AgreementFields) => patchDraft({ agreement: value })
  const catalogDestinations = useDestinationNames()
  const locationChoices = mergeDestinationChoices(catalogDestinations, [...APPLY_EXTRA_DESTINATIONS, ...prefLocations])
  const payload=nannyApplicationPayload(draft,existingApplicationId)
  const fileKinds=Object.keys(files).map(key=>APPLICATION_UPLOAD_FIELDS[key]||key)
  const clientIssues=applicationIssues(payload,fileKinds,validationDate)
  function snapshot(field:ApplicationField){
    const file=Object.entries(APPLICATION_UPLOAD_FIELDS).find(([,value])=>value===field)?.[0]
    if(file)return JSON.stringify(files[file]?[files[file].name,files[file].size,files[file].lastModified]:null)
    if(field==='workingHours')return JSON.stringify([payload.workingHoursAnytime,payload.earliestStart,payload.latestEnd])
    if(field==='agreementAccepted')return JSON.stringify([payload.agreementAccepted,payload.agreementVersion])
    return JSON.stringify(payload[field as keyof typeof payload]??null)
  }
  const uploadedIssues=Object.entries(uploadProblems).filter(([field])=>field!=='cogc'||['yes','have','renewing'].includes(cogcStatus)).map(([field,message])=>applicationIssue(field as ApplicationField,message!))
  const currentServerIssues=serverIssues.filter(issue=>issue.snapshot===snapshot(issue.field)&&(issue.field!=='cogc'||['yes','have','renewing'].includes(cogcStatus))&&(issue.field!=='cogcDate'||cogcStatus==='yes'))
  const allIssues=mergeApplicationIssues(uploadedIssues,currentServerIssues,clientIssues)
  const visibleIssues=mergeApplicationIssues(uploadedIssues,currentServerIssues,clientIssues.filter(issue=>validatedSteps[issue.step]))
  const stepIssueCounts=STEPS.map((_,index)=>visibleIssues.filter(issue=>issue.step===index).length)
  function focusIssue(issue:ApplicationIssue){
    setStep(issue.step)
    setFocusRequest(previous=>({field:issue.field,sequence:(previous?.sequence||0)+1}))
  }
  useEffect(()=>{
    if(!focusRequest)return
    const frame=requestAnimationFrame(()=>{
      const field=formPanel.current?.querySelector<HTMLElement>(`[data-validation-field="${focusRequest.field}"]`)
      if(!field)return
      for(let parent=field.parentElement;parent;parent=parent.parentElement)if(parent instanceof HTMLDetailsElement)parent.open=true
      const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches
      field.scrollIntoView({behavior:reduced?'instant':'smooth',block:'center'})
      const input=field.querySelector<HTMLElement>('input:not([type="hidden"]):not([disabled]),textarea:not([disabled]),select:not([disabled]),button:not([disabled])')
      ;(input||field).focus({preventScroll:true})
    })
    return ()=>cancelAnimationFrame(frame)
  },[step,focusRequest])
  useEffect(()=>{if(errors.length)formPanel.current?.querySelector<HTMLElement>('.step-error')?.focus()},[errors])
  function showServerIssues(body:{issues?:unknown}){
    const issues=readApplicationIssues(body.issues)
    if(!issues.length)return false
    setServerIssues(issues.map(issue=>({...issue,snapshot:snapshot(issue.field)})))
    setValidatedSteps([true,true,true,true]);setErrors([]);focusIssue(issues[0]);return true
  }

  function toggleArr(arr: string[], val: string, set: (a: string[]) => void) {
    set(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val])
  }

  function handleUpload(name:string,file:File|null){
    const field=APPLICATION_UPLOAD_FIELDS[name]||'certificate'
    const photo=['photo','selfie'].includes(field)
    const extension=file?.name.split('.').pop()?.toLowerCase()||''
    const problem=file?.size===0?'Choose a file that contains your document.':file&&file.size>APPLICATION_FILE_MAX_BYTES?'Each file must be 5 MB or smaller.':file&&!['jpg','jpeg','png','webp','pdf','heic','heif'].includes(extension)?'Choose a JPG, PNG, WebP, HEIC or PDF document.':file&&photo&&extension==='pdf'?'Choose a JPG, PNG, WebP or HEIC photo for this field.':''
    if(problem){setUploadProblems(previous=>({...previous,[field]:problem}));focusIssue(applicationIssue(field,problem));return false}
    setUploadProblems(previous=>{const next={...previous};delete next[field];return next})
    setServerIssues(previous=>previous.filter(issue=>issue.field!==field));setFile(name,file);return true
  }

  function goStep(n:number,validateCurrent=false){
    if(!filesReady)return
    if(n>step&&(validateCurrent||n>draft.maxStep)){
      setValidatedSteps(previous=>previous.map((value,index)=>index===step?true:value))
      const issues=allIssues.filter(issue=>issue.step===step)
      if(issues.length){setErrors([]);focusIssue(issues[0]);return}
    }
    setFocusRequest(null);setErrors([]);setStep(n)
  }

  async function submitForm() {
    if (submitting) return
    const payload=nannyApplicationPayload(draft,existingApplicationId,submissionKey.current)
    if(!draft.submissionKey)patchDraft({submissionKey:payload.submissionKey})
    if(!filesReady)return
    setValidatedSteps([true,true,true,true]);setErrors([])
    if(allIssues.length){focusIssue(allIssues[0]);return}
    setServerIssues([])
    setSubmitting(true)
    setUploadProgress('Preparing private uploads…')
    try {
      const namedFiles = Object.entries(files).map(([key, file]) => ({
        key: APPLICATION_UPLOAD_FIELDS[key] || key,
        file,
      }))
      const preparation = await clientFetch('/api/apply/uploads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payload,
          files: namedFiles.map(({ key, file }) => ({
            key,
            name: file.name,
            size: file.size,
          })),
        }),
      })
      const prepared = await preparation.json()
      if(!preparation.ok){if(showServerIssues(prepared))return;throw new Error(prepared.error||'Could not prepare your uploads.')}
      const storage = createSupabaseBrowser().storage
      for (const [index, entry] of prepared.entries.entries()) {
        setUploadProgress(
          `Uploading document ${index + 1} of ${prepared.entries.length}…`,
        )
        const file = namedFiles.find((item) => item.key === entry.key)?.file
        if (!file) throw new Error('A required file is missing.')
        const { error } = await storage
          .from(entry.bucket)
          .uploadToSignedUrl(entry.path, entry.token, file, { contentType: file.type })
        if (error)
          throw new Error(
            'A document upload failed. Your application has not been submitted; please retry.',
          )
      }
      setUploadProgress('Verifying and saving your complete application…')
      const res = await clientFetch('/api/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ manifest: prepared.manifest }),
      })
      const data = await res.json().catch(() => null)
      if (res.ok) {
        setSubmitted(true)
        await clearFiles()
        await clearDraft()
        updateDraft(() => ({ ...EMPTY_DRAFT, firstName, lastName, email, submitted: true }))
        window.scrollTo({ top: 0, behavior: 'smooth' })
      } else {
        if(!showServerIssues(data||{}))setErrors([data?.error || 'Submission failed. Please try again.'])
      }
    } catch (error) {
      setErrors([
        error instanceof Error
          ? error.message
          : 'Network error. Please check your connection.',
      ])
    } finally {
      setSubmitting(false)
      setUploadProgress('')
    }
  }

  // ── Tier eligibility ──
  function getTierEligibility() {
    const yrs = parseInt(expYears || '0')
    const hasCert = certifications.some(Boolean)
    const hasCogc = cogcStatus === 'yes'
    const multilingual = languages.length >= 3
    const gold = yrs >= 5 && hasCert && hasCogc && multilingual
    const silver = yrs >= 2 && hasCogc
    return { gold, silver, bronze: true }
  }
  const tiers = getTierEligibility()

  if (submitted) {
    return (
      <>
        <nav className="nav">
          <Link href="/" className="nav-logo">
            <BrandLogo />
          </Link>
        </nav>
        <div className="success-screen active" style={{ paddingTop: '8rem' }}>
          <div className="success-icon">✅</div>
          <h2>Application Submitted!</h2>
          <p>
            Thank you, {firstName}! Your application has been received. Our team will
            review your details, experience and documents, and contact you by email with
            the next steps. Submitting an application does not approve your profile.
          </p>
          <p style={{ fontSize: '0.85rem', marginTop: '0.5rem' }}>
            Check <strong>{email}</strong> for your confirmation.
          </p>
          <div className="success-steps">
            <div className="success-step">
              <div className="success-step-num">1</div>
              <p>Application and document review</p>
            </div>
            <div className="success-step">
              <div className="success-step-num">2</div>
              <p>Document and reference review</p>
            </div>
            <div className="success-step">
              <div className="success-step-num">3</div>
              <p>Background verification &amp; onboarding</p>
            </div>
            <div className="success-step">
              <div className="success-step-num">4</div>
              <p>Review your recorded agreement acceptance, then receive marketplace activation</p>
            </div>
          </div>
          <div style={{ marginTop: '2.5rem', maxWidth: 520, marginInline: 'auto', textAlign: 'left' }}>
            {existingApplicationId || accountId ? <Link href="/nanny" className="btn-coral">Return to nanny portal</Link> :
              <EmailOtpForm purpose="signup" initialRole="nanny" initialEmail={email} initialFullName={`${firstName} ${lastName}`.trim()} applicationSignup next="/nanny" onVerified={() => { void clearDraft() }} />}
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <nav className="nav">
        <Link href="/" className="nav-logo">
          <BrandLogo />
        </Link>
        <Link href="/" className="nav-back">
          ← Back to Home
        </Link>
      </nav>

      <main className={styles.application} id="main-content">
        <aside className={styles.imagePanel} aria-label="A career built around care">
          <ImageSlideshow
            slides={applicationSlides}
            label="Everyday childcare moments"
            sizes="(max-width: 980px) 100vw, 50vw"
            priority
          />
          <div className={styles.imageShade} />
          <div className={styles.imageCopy}>
            <CareIcon kind="sun" />
            <p className={styles.imageEyebrow}>Good care makes room for good days</p>
            <h2>
              Your care.
              <br />
              <em>Their happy memories.</em>
            </h2>
            <p>
              Bring your experience, your patience and the little things that make you,
              you. There&apos;s a family looking for care like yours.
            </p>
          </div>
          <span className={styles.imageCredit}>AI-generated lifestyle illustration</span>
        </aside>
        <div
          ref={formPanel}
          className={styles.formPanel}
          role="region"
          aria-label="Nanny application form"
          tabIndex={0}
        >
          <div className={styles.formInner}>
            <header className={styles.header}>
              <p className={styles.eyebrow}>Become a VacayNanny</p>
              <h1>
                Care comes naturally.
                <br />
                <em>Start here.</em>
              </h1>
              <p>
                Tell us about yourself and the experience you bring. We&apos;ll guide you
                through the rest, one step at a time.
              </p>
              <p className="field-hint">Your answers, agreement details and selected documents are saved on this device. Return using the same browser to continue where you left off. Use a private device for your personal documents.</p>
              {existingApplicationId && <p role="status">Complete the records for your existing nanny profile. Your current account, profile and placements stay linked. You must enter your legal details and accept the agreement yourself.</p>}
              <div className={styles.introNote}>
                <CareIcon kind="leaf" />
                <span>
                  Your details and documents are reviewed before your profile can be
                  approved.
                </span>
              </div>
            </header>
            <nav className={styles.progress} aria-label="Application progress">
              <label className={styles.mobileProgress}>
                <span>Your application</span>
                <select
                  aria-label="Application step"
                  value={step}
                  onChange={(event) => goStep(Number(event.target.value))}
                >
                  {STEPS.map((label, index) => (
                    <option key={label} value={index} disabled={!filesReady || index > draft.maxStep}>
                      {index + 1} of {STEPS.length} · {label}{stepIssueCounts[index]?` — ${stepIssueCounts[index]} to fix`:''}
                    </option>
                  ))}
                </select>
              </label>
              <ol>
                {STEPS.map((label, index) => (
                  <li key={label} className={stepIssueCounts[index]?styles.stepHasError:undefined}>
                    <button
                      type="button"
                      disabled={!filesReady || index > draft.maxStep}
                      aria-current={index === step ? 'step' : undefined}
                      onClick={() => goStep(index)}
                    >
                      <span className={index < draft.maxStep ? styles.complete : ''}>
                        {stepIssueCounts[index]?'!':index < draft.maxStep ? '✓' : index + 1}
                      </span>
                      <span>{label}{stepIssueCounts[index]>0&&<span className={styles.stepIssueCount}>{stepIssueCounts[index]} to fix</span>}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
            <ApplicationValidationContext.Provider value={visibleIssues}><div className={`form-container ${styles.form}`} id="application-form">
              <ApplicationErrorSummary issues={visibleIssues} errors={errors} onSelect={focusIssue}/>

              {/* ── STEP 1: Personal Info ── */}
              <p role="status" aria-live="polite" className="draft-status">{!filesReady ? 'Restoring your saved documents…' : filesSaving ? 'Saving selected documents…' : filesError || saveStatus}</p>
              <p className="step-num" aria-live="polite">Step {step + 1} of {STEPS.length}: {STEPS[step]}</p>
              {step === 0 && (
                <div className="form-step active">
                  <div className="step-header">

                    <h2 tabIndex={-1}>Personal Information</h2>
                    <p>
                      Tell us about yourself. This information helps us match you with the
                      right families.
                    </p>
                  </div>
                  <div className="form-card">
                    <h3>Basic Details</h3>
                    <div className="field-row">
                      <ValidatedField field="firstName" className="field">
                        <label htmlFor="app-first-name">
                          First Name <span className="req">*</span>
                        </label>
                        <input
                          id="app-first-name"
                          autoComplete="given-name"
                          type="text"
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          placeholder="Jane"
                        />
                      </ValidatedField>
                      <ValidatedField field="lastName" className="field">
                        <label htmlFor="app-last-name">
                          Last Name <span className="req">*</span>
                        </label>
                        <input
                          id="app-last-name"
                          autoComplete="family-name"
                          type="text"
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          placeholder="Doe"
                        />
                      </ValidatedField>
                    </div>
                    <div className="field-row">
                      <ValidatedField field="dateOfBirth" className="field">
                        <label htmlFor="app-dob">
                          Date of Birth <span className="req">*</span>
                        </label>
                        <DatePicker {...validationControlProps(visibleIssues,'dateOfBirth')}
                          id="app-dob"
                          autoComplete="bday"
                          calendarLabel="date of birth"
                          max={birthDateLimit()}
                          value={dob}
                          onValueChange={setDob}
                        />
                        <span className="field-hint">Must be 21 years or older.</span>
                      </ValidatedField>
                      <ValidatedField field="gender" className="field">
                        <label htmlFor="app-gender">
                          Gender <span className="req">*</span>
                        </label>
                        <select
                          id="app-gender"
                          value={gender}
                          onChange={(e) => setGender(e.target.value)}
                        >
                          <option value="">Select gender</option>
                          <option>Female</option>
                          <option>Male</option>
                          <option>Non-binary</option>
                          <option>Prefer not to say</option>
                        </select>
                      </ValidatedField>
                    </div>
                  </div>

                  <div className="form-card">
                    <h3>Contact Details</h3>
                    <div className="field-row">
                      <ValidatedField field="phone" className="field">
                        <label htmlFor="app-phone">
                          Phone Number <span className="req">*</span>
                        </label>
                        <PhoneInput
                          id="app-phone"
                          value={phone}
                          onChange={setPhone}
                          countryCode={countryCode}
                          onCodeChange={setCountryCode}
                        />
                        <span className="field-hint">
                          Kenyan numbers: 07xx or 011x format
                        </span>
                      </ValidatedField>
                      <ValidatedField field="email" className="field">
                        <label htmlFor="app-email">
                          Email Address <span className="req">*</span>
                        </label>
                        <input
                          id="app-email"
                          readOnly={Boolean(existingApplicationId)}
                          autoComplete="email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="jane@email.com"
                        />
                      </ValidatedField>
                    </div>
                    <div className="field-row">
                      <ValidatedField field="county" className="field">
                        <label htmlFor="app-county">
                          County <span className="req">*</span>
                        </label>
                        <select
                          id="app-county"
                          value={county}
                          onChange={(e) => setCounty(e.target.value)}
                        >
                          <option value="">Select county</option>
                          {[
                            'Nairobi',
                            'Mombasa',
                            'Kwale',
                            'Kilifi',
                            'Tana River',
                            'Lamu',
                            'Taita-Taveta',
                            'Garissa',
                            'Wajir',
                            'Mandera',
                            'Marsabit',
                            'Isiolo',
                            'Meru',
                            'Tharaka-Nithi',
                            'Embu',
                            'Kitui',
                            'Machakos',
                            'Makueni',
                            'Nyandarua',
                            'Nyeri',
                            'Kirinyaga',
                            "Murang'a",
                            'Kiambu',
                            'Turkana',
                            'West Pokot',
                            'Samburu',
                            'Trans-Nzoia',
                            'Uasin Gishu',
                            'Elgeyo-Marakwet',
                            'Nandi',
                            'Baringo',
                            'Laikipia',
                            'Nakuru',
                            'Narok',
                            'Kajiado',
                            'Kericho',
                            'Bomet',
                            'Kakamega',
                            'Vihiga',
                            'Bungoma',
                            'Busia',
                            'Siaya',
                            'Kisumu',
                            'Homa Bay',
                            'Migori',
                            'Kisii',
                            'Nyamira',
                          ].map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </ValidatedField>
                      <ValidatedField field="town" className="field">
                        <label htmlFor="app-town">
                          Town / City <span className="req">*</span>
                        </label>
                        <input
                          id="app-town"
                          type="text"
                          value={town}
                          onChange={(e) => setTown(e.target.value)}
                          placeholder="e.g. Diani Beach"
                        />
                      </ValidatedField>
                    </div>
                  </div>

                  <ValidatedField field="languages" className="form-card">
                    <h3>Languages Spoken</h3>
                    <div className="check-grid">
                      {[
                        'English',
                        'Swahili',
                        'French',
                        'German',
                        'Italian',
                        'Spanish',
                        'Arabic',
                        'Chinese (Mandarin)',
                        'Sign Language',
                      ].map((lang) => (
                        <CheckItem
                          key={lang}
                          label={lang}
                          checked={languages.includes(lang)}
                          onChange={() => toggleArr(languages, lang, setLanguages)}
                        />
                      ))}
                    </div>
                  </ValidatedField>

                  <div className="form-card">
                    <h3>
                      Brief Bio <span className="optional-tag">Optional</span>
                    </h3>
                    <ValidatedField field="bio" className="field field-row single">
                      <label htmlFor="application-detail-1">Tell families about yourself</label>
                      <textarea id="application-detail-1"
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Describe your personality, childcare philosophy, and what families can expect from you..."
                        style={{ minHeight: '120px' }}
                      />
                    </ValidatedField>
                  </div>


                </div>
              )}

              {/* ── STEP 2: Identity ── */}
              {step === 0 && (
                <div className="form-step active">
                  <div className="step-header">

                    <h2 tabIndex={-1}>Identity Verification</h2>
                    <p>
                      We verify all nannies to keep families safe. Your documents are
                      stored securely and never shared without your consent.
                    </p>
                  </div>

                  <div className="info-note">
                    <span className="icon">🔒</span>
                    All documents are encrypted and stored securely. Used only for
                    verification purposes.
                  </div>

                  <div className="form-card">
                    <h3>Government ID</h3>
                    <div className="field-row">
                      <ValidatedField field="nationalIdNumber" className="field">
                        <label htmlFor="application-detail-2">
                          National ID Number <span className="req">*</span>
                        </label>
                        <input id="application-detail-2"
                          type="text"
                          value={idNumber}
                          onChange={(e) => setIdNumber(e.target.value)}
                          placeholder="e.g. 12345678"
                        />
                      </ValidatedField>
                      <ValidatedField field="kraPin" className="field">
                        <label htmlFor="application-detail-3">
                          KRA PIN <span className="optional-tag">Optional</span>
                        </label>
                        <input id="application-detail-3"
                          type="text"
                          value={kraPin}
                          onChange={(e) => setKraPin(e.target.value)}
                          placeholder="A000000000Z"
                        />
                      </ValidatedField>
                    </div>
                  </div>

                  <div className="form-card">
                    <h3>Document Uploads</h3>
                    <div className="upload-grid">
                      <ValidatedField field="id_front" className=""><UploadBox
                        name="nationalId"
                        selectedFile={files["nationalId"]}
                        label="Upload National ID (front)"
                        hint="JPG, PNG or PDF · Max 5MB"
                        onFile={handleUpload}
                      /></ValidatedField>
                      <ValidatedField field="id_back" className=""><UploadBox
                        name="nationalIdBack"
                        selectedFile={files["nationalIdBack"]}
                        label="Upload National ID (back)"
                        hint="JPG, PNG or PDF · Max 5MB"
                        onFile={handleUpload}
                      /></ValidatedField>
                    </div>
                    <ValidatedField field="passport" className=""><UploadBox
                      name="passport"
                        selectedFile={files["passport"]}
                      label="Upload Passport Photo Page (optional)"
                      hint="Required for Gold-tier international travel nannies"
                      onFile={handleUpload}
                    /></ValidatedField>
                  </div>

                  <div className="form-card">
                    <h3>
                      Headshot Photo <span className="req">*</span>
                    </h3>
                    <ValidatedField field="photo" className=""><UploadBox
                      name="headshot"
                        selectedFile={files["headshot"]}
                      label="Upload a clear headshot photo"
                      hint="JPG or PNG · Professional photo preferred · Max 5MB"
                      onFile={handleUpload}
                    /></ValidatedField>
                  </div>

                  <div className="form-card">
                    <h3>
                      Identity selfie <span className="req">*</span>
                    </h3>
                    <p
                      style={{
                        fontSize: '0.85rem',
                        color: 'rgba(23,50,77,0.5)',
                        marginBottom: 16,
                      }}
                    >
                      Hold your National ID next to your face. Good lighting, face clearly
                      visible.
                    </p>
                    <ValidatedField field="selfie" className=""><UploadBox
                      name="selfie"
                        selectedFile={files["selfie"]}
                      label="Upload identity selfie"
                      hint="JPG or PNG · Face and ID both visible"
                      onFile={handleUpload}
                    /></ValidatedField>
                  </div>

                  <div className="btn-row">
                    <span />
                    <button className="btn-primary" onClick={() => goStep(1,true)}>Continue →</button>
                  </div>
                </div>
              )}

              {/* ── STEP 3: Background ── */}
              {step === 1 && (
                <div className="form-step active">
                  <div className="step-header">

                    <h2 tabIndex={-1}>Background Check</h2>
                    <p>
                      Police clearance is mandatory for all VacayNanny professionals. It
                      protects both you and the families you work with.
                    </p>
                  </div>

                  <ValidatedField field="cogcStatus" className="form-card">
                    <h3>Certificate of Good Conduct (CoGC)</h3>
                    <p
                      style={{
                        fontSize: '0.85rem',
                        color: 'rgba(23,50,77,0.5)',
                        marginBottom: '16px',
                        lineHeight: '1.55',
                      }}
                    >
                      A CoGC is issued by the Kenya Police Service and is valid for 1
                      year. You can apply online at{' '}
                      <a
                        href="https://www.ecitizen.go.ke"
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: 'var(--coral)' }}
                      >
                        eCitizen
                      </a>
                      .
                    </p>
                    <div className="radio-cards">
                      <RadioCard
                        label="Yes, I have a valid CoGC"
                        selected={cogcStatus === 'yes'}
                        onClick={() => setCogcStatus('yes')}
                      />
                      <RadioCard
                        label="Mine is expired and I am renewing it"
                        selected={cogcStatus === 'renewing'}
                        onClick={() => setCogcStatus('renewing')}
                      />
                      <RadioCard
                        label="No, I don't have one yet"
                        selected={cogcStatus === 'no'}
                        onClick={() => setCogcStatus('no')}
                      />
                    </div>
                    {cogcStatus === 'yes' && (
                      <ValidatedField field="cogcDate" className="field" style={{ marginTop: '16px' }}>
                        <label htmlFor="application-detail-4">CoGC Issue Date</label>
                        <DatePicker {...validationControlProps(visibleIssues,'cogcDate')} id="application-detail-4"
                          calendarLabel="CoGC issue date"
                          max={todayInNairobi()}
                          value={cogcDate}
                          onValueChange={setCogcDate}
                        />
                      </ValidatedField>
                    )}
                    {(cogcStatus === 'yes' || cogcStatus === 'renewing') && (
                      <div style={{ marginTop: '16px' }}>
                        <ValidatedField field="cogc" className=""><UploadBox
                          name="cogc"
                        selectedFile={files["cogc"]}
                          label={cogcStatus==='yes'?'Upload your CoGC':'Upload renewal documents (optional)'}
                          hint="PDF, JPG or PNG · Max 5MB"
                          onFile={handleUpload}
                        /></ValidatedField>
                      </div>
                    )}
                    {cogcStatus === 'no' && (
                      <div className="info-note" style={{ marginTop: '16px' }}>
                        <span className="icon">ℹ️</span>
                        You can still apply, but you must obtain your CoGC before
                        your first placement. We recommend applying via eCitizen
                        immediately. Cost is approximately KES 1,050.
                      </div>
                    )}
                  </ValidatedField>


                </div>
              )}

              {/* ── STEP 4: Experience ── */}
              {step === 1 && (
                <div className="form-step active">
                  <div className="step-header">

                    <h2 tabIndex={-1}>Experience & Qualifications</h2>
                    <p>
                      Your experience shapes which tier you qualify for. Be accurate, as we
                      verify with your references.
                    </p>
                  </div>

                  <div className="form-card">
                    <h3>Experience</h3>
                    <div className="field-row">
                      <ValidatedField field="experienceYears" className="field">
                        <label htmlFor="application-detail-5">
                          Years of Childcare Experience <span className="req">*</span>
                        </label>
                        <select id="application-detail-5"
                          value={expYears}
                          onChange={(e) => setExpYears(e.target.value)}
                        >
                          <option value="">Select</option>
                          <option value="0">Less than 1 year</option>
                          <option value="1">1 year</option>
                          <option value="2">2 years</option>
                          <option value="3">3 years</option>
                          <option value="4">4 years</option>
                          <option value="5">5 years</option>
                          <option value="7">6–9 years</option>
                          <option value="10">10+ years</option>
                        </select>
                      </ValidatedField>
                    </div>
                  </div>

                  <ValidatedField field="ageGroups" className="form-card">
                    <h3>
                      Age Groups You Can Care For <span className="req">*</span>
                    </h3>
                    <div className="check-grid">
                      {[
                        'Newborns (0–3 months)',
                        'Infants (3–12 months)',
                        'Toddlers (1–3 years)',
                        'Pre-schoolers (3–5 years)',
                        'School-age (6–10 years)',
                        'Pre-teens (11–14 years)',
                        'Teenagers (15+)',
                      ].map((ag) => (
                        <CheckItem
                          key={ag}
                          label={ag}
                          checked={ageGroups.includes(ag)}
                          onChange={() => toggleArr(ageGroups, ag, setAgeGroups)}
                        />
                      ))}
                    </div>
                  </ValidatedField>

                  <ValidatedField field="services" className="form-card">
                    <h3>
                      Services You Provide <span className="req">*</span>
                    </h3>
                    <div className="check-grid">
                      {[
                        'General childcare',
                        'Infant/newborn care',
                        'Overnight care',
                        'Special needs care',
                        'Tutoring / homework help',
                        'Meal preparation',
                        'Activity coordination',
                        'Transport / driving',
                        'Swimming supervision',
                        'Arts & crafts',
                        'Multilingual teaching',
                        'Travel nanny (international)',
                      ].map((svc) => (
                        <CheckItem
                          key={svc}
                          label={svc}
                          checked={services.includes(svc)}
                          onChange={() => toggleArr(services, svc, setServices)}
                        />
                      ))}
                    </div>
                  </ValidatedField>

                  <ValidatedField field="certifications" className="form-card">
                    <h3>
                      Certifications{' '}
                      <span className="optional-tag">Optional but recommended</span>
                    </h3>
                    <p
                      style={{
                        fontSize: '0.83rem',
                        color: 'rgba(23,50,77,0.45)',
                        marginBottom: '16px',
                      }}
                    >
                      Add any childcare, first-aid, or education certificates you hold.
                    </p>
                    {certifications.map((cert, i) => (
                      <div
                        key={i}
                        style={{
                          display: 'flex',
                          gap: '8px',
                          marginBottom: '8px',
                          alignItems: 'center',
                        }}
                      >
                        <input
                          type="text"
                          value={cert}
                          onChange={(e) => {
                            const next = [...certifications]
                            next[i] = e.target.value
                            setCertifications(next)
                          }}
                          placeholder={`Certificate ${i + 1} name`}
                          style={{ flex: 1 }}
                        />
                        {certifications.length > 1 && (
                          <button
                            onClick={() =>
                              setCertifications(certifications.filter((_, j) => j !== i))
                            }
                            style={{
                              background: 'rgba(220,60,60,0.15)',
                              border: '1px solid rgba(220,60,60,0.3)',
                              color: '#ff8a8a',
                              borderRadius: '8px',
                              padding: '10px 12px',
                              cursor: 'pointer',
                              fontSize: '0.8rem',
                            }}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      onClick={() => setCertifications([...certifications, ''])}
                      style={{
                        background: 'rgba(232,113,74,0.1)',
                        border: '1px solid rgba(232,113,74,0.25)',
                        color: 'var(--coral)',
                        borderRadius: '8px',
                        padding: '10px 16px',
                        cursor: 'pointer',
                        fontSize: '0.83rem',
                        marginTop: '4px',
                        fontFamily: 'DM Sans, sans-serif',
                      }}
                    >
                      + Add Certificate
                    </button>
                    {(certifications.some(Boolean)||files.certs) && (
                      <div style={{ marginTop: '16px' }}>
                        <ValidatedField field="certificate" className=""><UploadBox
                          name="certs"
                        selectedFile={files["certs"]}
                          label="Upload certificate documents"
                          hint="You can upload a single PDF with all certificates"
                          onFile={handleUpload}
                        /></ValidatedField>
                      </div>
                    )}
                  </ValidatedField>


                </div>
              )}

              {/* ── STEP 5: Skills ── */}
              {step === 1 && (
                <div className="form-step active">
                  <div className="step-header">

                    <h2 tabIndex={-1}>Skills & Abilities</h2>
                    <p>Help families know exactly what you bring to their holiday.</p>
                  </div>

                  <ValidatedField field="swimming" className="form-card">
                    <h3>Swimming</h3>
                    <div className="radio-cards">
                      <RadioCard
                        label="I cannot swim"
                        selected={swimming === 'none'}
                        onClick={() => setSwimming('none')}
                      />
                      <RadioCard
                        label="I can swim (basic)"
                        selected={swimming === 'basic'}
                        onClick={() => setSwimming('basic')}
                      />
                      <RadioCard
                        label="Strong swimmer, comfortable supervising children in pools or the ocean"
                        selected={swimming === 'strong'}
                        onClick={() => setSwimming('strong')}
                      />
                      <RadioCard
                        label="Certified lifeguard"
                        selected={swimming === 'lifeguard'}
                        onClick={() => setSwimming('lifeguard')}
                      />
                    </div>
                  </ValidatedField>

                  <ValidatedField field="cooking" className="form-card">
                    <h3>Cooking for Children</h3>
                    <div className="radio-cards">
                      <RadioCard
                        label="Basic meal prep (simple dishes, reheating)"
                        selected={cooking === 'basic'}
                        onClick={() => setCooking('basic')}
                      />
                      <RadioCard
                        label="Good cook, able to prepare balanced children's meals"
                        selected={cooking === 'good'}
                        onClick={() => setCooking('good')}
                      />
                      <RadioCard
                        label="Experienced with dietary restrictions and allergies"
                        selected={cooking === 'experienced'}
                        onClick={() => setCooking('experienced')}
                      />
                    </div>
                  </ValidatedField>

                  <ValidatedField field="tutoring" className="form-card">
                    <h3>Tutoring / Educational Support</h3>
                    <div className="radio-cards">
                      <RadioCard
                        label="Not applicable"
                        selected={tutoring === 'none'}
                        onClick={() => setTutoring('none')}
                      />
                      <RadioCard
                        label="Basic homework help (primary school)"
                        selected={tutoring === 'basic'}
                        onClick={() => setTutoring('basic')}
                      />
                      <RadioCard
                        label="Secondary school tutoring"
                        selected={tutoring === 'secondary'}
                        onClick={() => setTutoring('secondary')}
                      />
                      <RadioCard
                        label="Montessori / early childhood education trained"
                        selected={tutoring === 'montessori'}
                        onClick={() => setTutoring('montessori')}
                      />
                    </div>
                  </ValidatedField>

                  <ValidatedField field="driving" className="form-card">
                    <h3>Driving</h3>
                    <div className="radio-cards">
                      <RadioCard
                        label="I don't drive"
                        selected={driving === 'none'}
                        onClick={() => setDriving('none')}
                      />
                      <RadioCard
                        label="I hold a valid Kenyan driver's licence"
                        selected={driving === 'kenya'}
                        onClick={() => setDriving('kenya')}
                      />
                      <RadioCard
                        label="I hold an international driver's licence"
                        selected={driving === 'international'}
                        onClick={() => setDriving('international')}
                      />
                    </div>
                  </ValidatedField>

                  <ValidatedField field="specialNeeds" className="form-card">
                    <h3>Special Needs Experience</h3>
                    <div className="radio-cards">
                      <RadioCard
                        label="No specific experience"
                        selected={specialNeeds === 'none'}
                        onClick={() => setSpecialNeeds('none')}
                      />
                      <RadioCard
                        label="Some exposure (autism-friendly approaches)"
                        selected={specialNeeds === 'some'}
                        onClick={() => setSpecialNeeds('some')}
                      />
                      <RadioCard
                        label="Trained and experienced in caring for children with disabilities"
                        selected={specialNeeds === 'trained'}
                        onClick={() => setSpecialNeeds('trained')}
                      />
                      <RadioCard
                        label="Certified special needs educator / therapist"
                        selected={specialNeeds === 'certified'}
                        onClick={() => setSpecialNeeds('certified')}
                      />
                    </div>
                  </ValidatedField>

                  {/* Tier eligibility preview */}
                  <div className="form-card">
                    <h3>Your Likely Tier Based on Application</h3>
                    <div className="tier-cards">
                      <div className={`tier-card bronze${tiers.bronze ? '' : ''}`}>
                        <div className="tier-card-label">Bronze</div>
                        <h4>Entry Level</h4>
                        <div className="tier-req">
                          <span className="dot">•</span> Any experience level
                        </div>
                        <div className="tier-req">
                          <span className="dot">•</span> Valid national ID
                        </div>
                        <div className="tier-req">
                          <span className="dot">•</span> CoGC (can apply later)
                        </div>
                        <div
                          className={`tier-eligible-badge${tiers.bronze ? ' show' : ''}`}
                        >
                          Eligible ✓
                        </div>
                      </div>
                      <div className={`tier-card silver`}>
                        <div className="tier-card-label">Silver</div>
                        <h4>Professional</h4>
                        <div className="tier-req">
                          <span className="dot">•</span> 2+ years experience
                        </div>
                        <div className="tier-req">
                          <span className="dot">•</span> Valid CoGC
                        </div>
                        <div className="tier-req">
                          <span className="dot">•</span> First-aid certified
                        </div>
                        <div
                          className={`tier-eligible-badge${tiers.silver ? ' show' : ''}`}
                        >
                          Eligible ✓
                        </div>
                      </div>
                      <div className={`tier-card gold`}>
                        <div className="tier-card-label">Gold</div>
                        <h4>Elite</h4>
                        <div className="tier-req">
                          <span className="dot">•</span> 5+ years experience
                        </div>
                        <div className="tier-req">
                          <span className="dot">•</span> 3+ languages
                        </div>
                        <div className="tier-req">
                          <span className="dot">•</span> Passport holder
                        </div>
                        <div
                          className={`tier-eligible-badge${tiers.gold ? ' show' : ''}`}
                        >
                          Eligible ✓
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="btn-row">
                    <button className="btn-ghost" onClick={() => goStep(0)}>← Back</button>
                    <button className="btn-primary" onClick={() => goStep(2,true)}>Continue →</button>
                  </div>
                </div>
              )}

              {/* ── STEP 6: References ── */}
              {step === 2 && (
                <div className="form-step active">
                  <div className="step-header">

                    <h2 tabIndex={-1}>Professional References</h2>
                    <p>
                      Provide two references who can speak to your childcare experience
                      and character. They must be reachable by phone or email.
                    </p>
                  </div>

                  <div className="reference-block">
                    <h4>Reference 1</h4>
                    <div className="field-row">
                      <ValidatedField field="ref1Name" className="field">
                        <label htmlFor="application-detail-6">
                          Full Name <span className="req">*</span>
                        </label>
                        <input id="application-detail-6"
                          type="text"
                          value={ref1Name}
                          onChange={(e) => setRef1Name(e.target.value)}
                          placeholder="e.g. Mary Kamau"
                        />
                      </ValidatedField>
                      <ValidatedField field="ref1Relationship" className="field">
                        <label htmlFor="application-detail-7">
                          Relationship to You <span className="req">*</span>
                        </label>
                        <select id="application-detail-7"
                          value={ref1Rel}
                          onChange={(e) => setRef1Rel(e.target.value)}
                        >
                          <option value="">Select</option>
                          <option>Former Employer</option>
                          <option>Supervisor</option>
                          <option>Colleague</option>
                          <option>Family Friend</option>
                          <option>Teacher / Trainer</option>
                          <option>Other Professional</option>
                        </select>
                      </ValidatedField>
                    </div>
                    <div className="field-row">
                      <ValidatedField field="ref1Employer" className="field">
                        <label htmlFor="application-detail-8">Employer / Organisation</label>
                        <input id="application-detail-8"
                          type="text"
                          value={ref1Employer}
                          onChange={(e) => setRef1Employer(e.target.value)}
                          placeholder="Where they work"
                        />
                      </ValidatedField>
                    </div>
                    <div className="field-row">
                      <ValidatedField field="ref1Phone" className="field">
                        <label htmlFor="application-detail-9">
                          Phone Number <span className="req">*</span>
                        </label>
                        <PhoneInput id="application-detail-9"
                          value={ref1Phone}
                          onChange={setRef1Phone}
                          countryCode={ref1Contact}
                          onCodeChange={setRef1Contact}
                        />
                      </ValidatedField>
                      <ValidatedField field="ref1Email" className="field">
                        <label htmlFor="application-detail-10">
                          Email Address <span className="optional-tag">Optional</span>
                        </label>
                        <input id="application-detail-10"
                          type="email"
                          value={ref1Email}
                          onChange={(e) => setRef1Email(e.target.value)}
                          placeholder="ref@email.com"
                        />
                      </ValidatedField>
                    </div>
                  </div>

                  <div className="reference-block">
                    <h4>Reference 2</h4>
                    <div className="field-row">
                      <ValidatedField field="ref2Name" className="field">
                        <label htmlFor="application-detail-11">
                          Full Name <span className="req">*</span>
                        </label>
                        <input id="application-detail-11"
                          type="text"
                          value={ref2Name}
                          onChange={(e) => setRef2Name(e.target.value)}
                          placeholder="e.g. James Odhiambo"
                        />
                      </ValidatedField>
                      <ValidatedField field="ref2Relationship" className="field">
                        <label htmlFor="application-detail-12">
                          Relationship to You <span className="req">*</span>
                        </label>
                        <select id="application-detail-12"
                          value={ref2Rel}
                          onChange={(e) => setRef2Rel(e.target.value)}
                        >
                          <option value="">Select</option>
                          <option>Former Employer</option>
                          <option>Supervisor</option>
                          <option>Colleague</option>
                          <option>Family Friend</option>
                          <option>Teacher / Trainer</option>
                          <option>Other Professional</option>
                        </select>
                      </ValidatedField>
                    </div>
                    <div className="field-row">
                      <ValidatedField field="ref2Employer" className="field">
                        <label htmlFor="application-detail-13">Employer / Organisation</label>
                        <input id="application-detail-13"
                          type="text"
                          value={ref2Employer}
                          onChange={(e) => setRef2Employer(e.target.value)}
                          placeholder="Where they work"
                        />
                      </ValidatedField>
                    </div>
                    <div className="field-row">
                      <ValidatedField field="ref2Phone" className="field">
                        <label htmlFor="application-detail-14">
                          Phone Number <span className="req">*</span>
                        </label>
                        <PhoneInput id="application-detail-14"
                          value={ref2Phone}
                          onChange={setRef2Phone}
                          countryCode={ref2Contact}
                          onCodeChange={setRef2Contact}
                        />
                      </ValidatedField>
                      <ValidatedField field="ref2Email" className="field">
                        <label htmlFor="application-detail-15">
                          Email Address <span className="optional-tag">Optional</span>
                        </label>
                        <input id="application-detail-15"
                          type="email"
                          value={ref2Email}
                          onChange={(e) => setRef2Email(e.target.value)}
                          placeholder="ref@email.com"
                        />
                      </ValidatedField>
                    </div>
                  </div>


                </div>
              )}

              {/* ── STEP 7: Availability ── */}
              {step === 2 && (
                <div className="form-step active">
                  <div className="step-header">

                    <h2 tabIndex={-1}>Availability & Preferences</h2>
                    <p>
                      Tell us when you&apos;re available and what kinds of placements you
                      prefer.
                    </p>
                  </div>

                  <ValidatedField field="availableDays" className="form-card">
                    <h3>
                      Available Days <span className="req">*</span>
                    </h3>
                    <div className="check-grid">
                      {[
                        'Monday',
                        'Tuesday',
                        'Wednesday',
                        'Thursday',
                        'Friday',
                        'Saturday',
                        'Sunday',
                      ].map((day) => (
                        <CheckItem
                          key={day}
                          label={day}
                          checked={availDays.includes(day)}
                          onChange={() => toggleArr(availDays, day, setAvailDays)}
                        />
                      ))}
                    </div>
                  </ValidatedField>

                  <ValidatedField field="workingHours" className="form-card">
                    <WorkingHoursFields id="application-hours" value={{ anytime: draft.workingHoursAnytime, earliest: earliestStart, latest: latestEnd }}
                      onChange={hours => patchDraft({ workingHoursAnytime: hours.anytime, earliestStart: hours.earliest, latestEnd: hours.latest })}/>
                  </ValidatedField>

                  <ValidatedField field="willingToTravel" className="form-card">
                    <h3>
                      Travel Willingness <span className="req">*</span>
                    </h3>
                    <div className="radio-cards">
                      <RadioCard
                        label="Local only, within my county"
                        selected={willingTravel === 'local'}
                        onClick={() => setWillingTravel('local')}
                      />
                      <RadioCard
                        label="Countrywide, anywhere in Kenya"
                        selected={willingTravel === 'kenya'}
                        onClick={() => setWillingTravel('kenya')}
                      />
                      <RadioCard
                        label="International, willing to travel abroad with families"
                        selected={willingTravel === 'international'}
                        onClick={() => setWillingTravel('international')}
                      />
                    </div>
                  </ValidatedField>

                  <ValidatedField field="preferredLocations" className="form-card">
                    <h3>Preferred Locations</h3>
                    <p
                      style={{
                        fontSize: '0.83rem',
                        color: 'rgba(23,50,77,0.45)',
                        marginBottom: '12px',
                      }}
                    >
                      Select destinations you&apos;d love to work in.
                    </p>
                    <div className="check-grid">
                      {locationChoices.map((loc) => (
                        <CheckItem
                          key={loc}
                          label={loc}
                          checked={prefLocations.includes(loc)}
                          onChange={() => toggleArr(prefLocations, loc, setPrefLocations)}
                        />
                      ))}
                    </div>
                  </ValidatedField>

                  <div className="form-card">
                    <h3>Additional Comfort Levels</h3>
                    <ValidatedField className="" field="comfortablePets" style={{ marginBottom: '16px' }}>
                      <p
                        style={{
                          fontSize: '0.85rem',
                          color: 'rgba(23,50,77,0.6)',
                          marginBottom: '10px',
                        }}
                      >
                        Are you comfortable working in homes with pets?
                      </p>
                      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        {[
                          'Yes, any pets',
                          'Yes, dogs/cats only',
                          'No pets',
                          'Depends on the pet',
                        ].map((opt) => (
                          <div
                            key={opt}
                            className={`check-item${comfortPets === opt ? ' checked' : ''}`}
                            style={{ flexBasis: 'calc(50% - 5px)', maxWidth: '260px' }}
                            onClick={() => setComfortPets(opt)}
                          >
                            <div
                              className={`check-box${comfortPets === opt ? ' checked' : ''}`}
                            >
                              {comfortPets === opt ? '✓' : ''}
                            </div>
                            <span className="check-label">{opt}</span>
                          </div>
                        ))}
                      </div>
                    </ValidatedField>
                    <ValidatedField className="" field="comfortableMultiple">
                      <p
                        style={{
                          fontSize: '0.85rem',
                          color: 'rgba(23,50,77,0.6)',
                          marginBottom: '10px',
                        }}
                      >
                        Comfortable caring for multiple children simultaneously?
                      </p>
                      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        {[
                          'Yes — up to 2',
                          'Yes — up to 4',
                          'Yes — any number',
                          'Prefer 1 child',
                        ].map((opt) => (
                          <div
                            key={opt}
                            className={`check-item${comfortMultiple === opt ? ' checked' : ''}`}
                            style={{ flexBasis: 'calc(50% - 5px)', maxWidth: '260px' }}
                            onClick={() => setComfortMultiple(opt)}
                          >
                            <div
                              className={`check-box${comfortMultiple === opt ? ' checked' : ''}`}
                            >
                              {comfortMultiple === opt ? '✓' : ''}
                            </div>
                            <span className="check-label">{multipleChildrenLabel(opt)}</span>
                          </div>
                        ))}
                      </div>
                    </ValidatedField>
                  </div>

                  <div className="btn-row">
                    <button className="btn-ghost" onClick={() => goStep(1)}>← Back</button>
                    <button className="btn-primary" onClick={() => goStep(3,true)}>Continue →</button>
                  </div>
                </div>
              )}

              {/* ── STEP 8: Review & Submit ── */}
              {step === 3 && (
                <div className="form-step active">
                  <div className="step-header">

                    <h2 tabIndex={-1}>Review & Submit</h2>
                    <p>
                      Please review your details carefully before submitting. You can go
                      back to any step to make changes.
                    </p>
                  </div>

                  <div className="review-section">
                    <h4>Personal Information</h4>
                    <div className="review-row">
                      <span className="review-key">Full Name</span>
                      <span className="review-val">
                        {firstName} {lastName}
                      </span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Date of Birth</span>
                      <span className="review-val">{dob}</span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Gender</span>
                      <span className="review-val">{gender}</span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Phone</span>
                      <span className="review-val">
                        {countryCode} {phone}
                      </span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Email</span>
                      <span className="review-val">{email}</span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Location</span>
                      <span className="review-val">
                        {town}, {county}
                      </span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Languages</span>
                      <span className="review-val">{languages.join(', ') || 'Not provided'}</span>
                    </div>
                  </div>

                  <div className="review-section">
                    <h4>Identity & Background</h4>
                    <div className="review-row">
                      <span className="review-key">National ID</span>
                      <span className="review-val">{idNumber || 'Not provided'}</span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">KRA PIN</span>
                      <span className="review-val">{kraPin || 'Not provided'}</span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Police Clearance</span>
                      <span className="review-val">
                        {cogcStatus === 'yes'
                          ? 'Valid CoGC'
                          : cogcStatus === 'renewing'
                            ? 'Renewing'
                            : 'Not yet obtained'}
                      </span>
                    </div>
                  </div>

                  <div className="review-section">
                    <h4>Experience & Skills</h4>
                    <div className="review-row">
                      <span className="review-key">Years Experience</span>
                      <span className="review-val">
                        {expYears ? `${expYears} year(s)` : 'Not provided'}
                      </span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Age Groups</span>
                      <span className="review-val">{ageGroups.join(', ') || 'Not provided'}</span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Services</span>
                      <span className="review-val">{services.join(', ') || 'Not provided'}</span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Swimming</span>
                      <span className="review-val">{swimming || 'Not provided'}</span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Certifications</span>
                      <span className="review-val">
                        {certifications.filter(Boolean).join(', ') || 'None listed'}
                      </span>
                    </div>
                  </div>

                  <div className="review-section">
                    <h4>References</h4>
                    <div className="review-row">
                      <span className="review-key">Reference 1</span>
                      <span className="review-val">
                        {ref1Name} ({ref1Rel})
                      </span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Ref 1 Phone</span>
                      <span className="review-val">
                        {ref1Contact} {ref1Phone}
                      </span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Reference 2</span>
                      <span className="review-val">
                        {ref2Name} ({ref2Rel})
                      </span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Ref 2 Phone</span>
                      <span className="review-val">
                        {ref2Contact} {ref2Phone}
                      </span>
                    </div>
                  </div>

                  <div className="review-section">
                    <h4>Availability</h4>
                    <div className="review-row">
                      <span className="review-key">Available Days</span>
                      <span className="review-val">{availDays.join(', ') || 'Not provided'}</span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Working Hours</span>
                      <span className="review-val">
                        {workingHoursSummary(draft.workingHoursAnytime, earliestStart, latestEnd)}
                      </span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Travel Willingness</span>
                      <span className="review-val">{willingTravel || 'Not provided'}</span>
                    </div>
                    <div className="review-row">
                      <span className="review-key">Preferred Locations</span>
                      <span className="review-val">
                        {prefLocations.join(', ') || 'Any'}
                      </span>
                    </div>
                  </div>

                  <NannyAgreementFields value={agreement} onChange={setAgreement} legalName={`${firstName} ${lastName}`.trim()} />

                  {/* CONSENTS */}
                  <div className="form-card" style={{ marginTop: '24px' }}>
                    <h3>Declarations & Consent</h3>
                    <ValidatedField field="consentBackground" className=""><label
                      className={`consent-item${consent1 ? ' checked' : ''}`}
                    >
                      <input className={styles.checkNative} type="checkbox" checked={consent1} onChange={event => setConsent1(event.target.checked)} />
                      <span aria-hidden="true" className={`consent-box${consent1 ? ' checked' : ''}`}>
                        {consent1 ? '✓' : ''}
                      </span>
                      <span className="consent-text">
                        I consent to VacayNanny conducting background checks, including
                        verification of my police clearance certificate and contacting my
                        references. <span className="req">*</span>
                      </span>
                    </label></ValidatedField>
                    <ValidatedField field="consentTerms" className=""><label
                      className={`consent-item${consent2 ? ' checked' : ''}`}
                    >
                      <input className={styles.checkNative} type="checkbox" checked={consent2} onChange={event => setConsent2(event.target.checked)} />
                      <span aria-hidden="true" className={`consent-box${consent2 ? ' checked' : ''}`}>
                        {consent2 ? '✓' : ''}
                      </span>
                      <span className="consent-text">
                        I agree to VacayNanny&apos;s{' '}
                        <a href="/terms" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--coral)' }}>
                          Terms of Service
                        </a>{' '}
                        and{' '}
                        <a href="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--coral)' }}>
                          Privacy Policy
                        </a>
                        , including the use of my data for matching me with families.{' '}
                        <span className="req">*</span>
                      </span>
                    </label></ValidatedField>
                    <ValidatedField field="consentAccuracy" className=""><label
                      className={`consent-item${consent3 ? ' checked' : ''}`}
                    >
                      <input className={styles.checkNative} type="checkbox" checked={consent3} onChange={event => setConsent3(event.target.checked)} />
                      <span aria-hidden="true" className={`consent-box${consent3 ? ' checked' : ''}`}>
                        {consent3 ? '✓' : ''}
                      </span>
                      <span className="consent-text">
                        I confirm that all information provided in this application is
                        accurate and truthful to the best of my knowledge. I understand
                        that providing false information may result in immediate
                        disqualification. <span className="req">*</span>
                      </span>
                    </label></ValidatedField>
                  </div>

                  <div className="btn-row">
                    {uploadProgress && (
                      <p role="status" aria-live="polite">
                        {uploadProgress}
                      </p>
                    )}
                    <button
                      className="btn-ghost"
                      style={{
                        background: 'transparent',
                        border: '1px solid rgba(23,50,77,0.2)',
                        color: 'var(--deep)',
                        borderRadius: '50px',
                        padding: '12px 24px',
                        cursor: 'pointer',
                        fontFamily: 'DM Sans, sans-serif',
                      }}
                      onClick={() => goStep(2)}
                    >
                      ← Back
                    </button>
                    <button
                      className="btn-submit"
                      onClick={submitForm}
                      disabled={submitting || !filesReady}
                    >
                      {submitting ? 'Submitting…' : 'Submit Application →'}
                    </button>
                  </div>
                </div>
              )}
            </div></ApplicationValidationContext.Provider>
          </div>
        </div>
      </main>
    </>
  )
}
