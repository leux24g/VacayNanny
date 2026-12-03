import { EMPTY_AGREEMENT, type AgreementFields } from './nanny-agreement-rules'
import { EMPTY_SIGNATURE, type OnlineSignatureFields } from './online-agreement-rules'

export type NannyDraft = {
  firstName: string
  lastName: string
  dob: string
  gender: string
  phone: string
  email: string
  county: string
  town: string
  step: number
  maxStep: number
  submissionKey: string
  submitted: boolean
  countryCode: string
  languages: string[]
  bio: string
  idNumber: string
  kraPin: string
  cogcStatus: string
  cogcDate: string
  expYears: string
  ageGroups: string[]
  services: string[]
  certifications: string[]
  swimming: string
  cooking: string
  tutoring: string
  driving: string
  specialNeeds: string
  ref1Name: string
  ref1Rel: string
  ref1Employer: string
  ref1Phone: string
  ref1Email: string
  ref1Contact: string
  ref2Name: string
  ref2Rel: string
  ref2Employer: string
  ref2Phone: string
  ref2Email: string
  ref2Contact: string
  availDays: string[]
  earliestStart: string
  latestEnd: string
  workingHoursAnytime: boolean
  willingTravel: string
  prefLocations: string[]
  comfortPets: string
  comfortMultiple: string
  consent1: boolean
  consent2: boolean
  consent3: boolean
  agreement: AgreementFields
  signature: OnlineSignatureFields
}
export const EMPTY_DRAFT: NannyDraft = {
  firstName: '',
  lastName: '',
  dob: '',
  gender: '',
  phone: '',
  email: '',
  county: '',
  town: '',
  step: 0, maxStep: 0, submissionKey: '', submitted: false,
  countryCode: '+254',
  languages: [],
  bio: '',
  idNumber: '',
  kraPin: '',
  cogcStatus: '',
  cogcDate: '',
  expYears: '',
  ageGroups: [],
  services: [],
  certifications: [''],
  swimming: '',
  cooking: '',
  tutoring: '',
  driving: '',
  specialNeeds: '',
  ref1Name: '',
  ref1Rel: '',
  ref1Employer: '',
  ref1Phone: '',
  ref1Email: '',
  ref1Contact: '+254',
  ref2Name: '',
  ref2Rel: '',
  ref2Employer: '',
  ref2Phone: '',
  ref2Email: '',
  ref2Contact: '+254',
  availDays: [],
  earliestStart: '',
  latestEnd: '',
  workingHoursAnytime: false,
  willingTravel: '',
  prefLocations: [],
  comfortPets: '',
  comfortMultiple: '',
  consent1: false,
  consent2: false,
  consent3: false,
  agreement: { ...EMPTY_AGREEMENT },
  signature: { ...EMPTY_SIGNATURE },
}
export const DRAFT_KEY = 'vn_nanny_form_v3'

export function parseNannyDraft(raw: string | null, initial: Partial<NannyDraft> = {}): NannyDraft {
  const defaults = { ...EMPTY_DRAFT, ...initial }
  if (!raw) return defaults
  try {
    const data = JSON.parse(raw)
    if (!data || typeof data !== 'object' || Array.isArray(data)) return defaults
    const result = { ...defaults }
    for (const key of Object.keys(EMPTY_DRAFT) as Array<keyof NannyDraft>) {
      const value = data[key], expected = EMPTY_DRAFT[key]
      if (Array.isArray(expected)) {
        if (Array.isArray(value) && value.every(item => typeof item === 'string')) Object.assign(result, { [key]: value })
      } else if (typeof expected === 'object') {
        if (value && typeof value === 'object' && key === 'agreement') result.agreement = { ...EMPTY_AGREEMENT, ...value }
        if (value && typeof value === 'object' && key === 'signature') result.signature = { ...EMPTY_SIGNATURE, ...value }
      } else if (typeof value === typeof expected) Object.assign(result, { [key]: value })
    }
    result.step = Math.min(3, Math.max(0, Math.trunc(result.step) || 0))
    result.maxStep = Math.min(3, Math.max(result.step, Math.trunc(result.maxStep) || 0))
    if (result.agreement.agreementVersion !== EMPTY_AGREEMENT.agreementVersion) result.agreement = { ...result.agreement, agreementAccepted: false, agreementVersion: EMPTY_AGREEMENT.agreementVersion }
    if (result.signature.agreementVersion !== EMPTY_SIGNATURE.agreementVersion) result.signature = { ...EMPTY_SIGNATURE }
    return result
  } catch { return defaults }
}
