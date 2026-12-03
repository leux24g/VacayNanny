export type UserRole = 'parent' | 'nanny' | 'admin'
export type NannyTier = 'bronze' | 'silver' | 'gold'
export type ApplicationStatus =
  | 'pending'
  | 'reviewing'
  | 'interview'
  | 'changes_requested'
  | 'approved'
  | 'rejected'
export type BookingStatus =
  | 'pending'
  | 'matched'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
export type CareType = 'standard' | 'extended' | 'overnight'
export type NannyResponse = 'pending' | 'accepted' | 'declined'
export type DocumentKind =
  | 'photo'
  | 'id_front'
  | 'id_back'
  | 'selfie'
  | 'cogc'
  | 'passport'
  | 'certificate'

export type Profile = {
  is_owner?: boolean
  staff_active?: boolean
  id: string
  role: UserRole
  full_name: string
  email: string | null
  phone: string | null
  avatar_url: string | null
  created_at: string
}

export type RegisteredAccount = {
  isOwner?: boolean
  staffActive?: boolean
  id: string
  fullName: string
  email: string | null
  phone: string | null
  role: UserRole
  hasProfile: boolean
  registeredAt: string
  lastSignInAt: string | null
}

export type Destination = {
  id: string
  slug: string
  name: string
  country: string
  image_url: string | null
  description: string | null
  is_active: boolean
  sort_order: number
}

export type Nanny = {
  review_status?: ApplicationStatus
  id: string
  user_id: string | null
  application_id: string | null
  slug: string
  display_name: string
  photo_url: string | null
  bio: string | null
  tier: NannyTier
  daily_rate_kes: number
  county: string | null
  town: string | null
  destinations: string[]
  languages: string[]
  age_groups: string[]
  services: string[]
  certifications: string[]
  tags: string[]
  available_days: string[]
  willing_to_travel: string | null
  is_active: boolean
  is_suspended?: boolean
  suspension_reason?: string | null
  rating_avg: number
  review_count: number
  safeguarding_completed_at: string | null
  created_at: string
}

export type Review = {
  id: string
  booking_id?: string | null
  nanny_id: string
  parent_name: string
  trip_label: string | null
  rating: number
  body: string
  avatar_url: string | null
  is_published: boolean
  created_at: string
  nannies?: Pick<Nanny, 'id' | 'display_name' | 'slug'> | null
}

export type Booking = {
  commission_bps?:number|null
  commercial_terms_version?:string|null
  my_slot?:number
  version?: number
  match_expires_at?: string | null
  booking_assignments?: BookingAssignment[]
  my_response?: NannyResponse | null
  my_completed_at?: string | null
  my_completion_report?: import('./completion-report').CompletionReport | null
  id: string
  parent_id: string | null
  nanny_id: string | null
  parent_name: string
  email: string
  phone: string | null
  destination: string
  check_in: string
  check_out: string
  children_ages?: number[] | null
  children_count: string | null
  youngest_age: string | null
  nannies_needed: string
  tier: string | null
  notes: string | null
  status: BookingStatus
  total_amount_kes: number | null
  care_type: CareType
  parent_confirmed_at: string | null
  nanny_response: NannyResponse | null
  nanny_responded_at: string | null
  cancelled_at: string | null
  cancellation_reason: string | null
  refund_percent: number | null
  replacement_requested_at: string | null
  replacement_fulfilled_at: string | null
  replaced_nanny_id: string | null
  addon_codes?: string[]
  payment_status?: 'unpaid' | 'paid' | 'not_required' | 'refund_pending' | 'refunded'
  paid_at?: string | null
  guest_access_token_hash?: string | null
  created_at: string
  updated_at?: string
  nannies?: Pick<
    Nanny,
    | 'id'
    | 'display_name'
    | 'slug'
    | 'photo_url'
    | 'tier'
    | 'daily_rate_kes'
    | 'safeguarding_completed_at'
  > | null
  review?: Pick<
    Review,
    'id' | 'rating' | 'body' | 'trip_label' | 'is_published' | 'created_at'
  > | null
}

export type BookingAssignment = {
  completion_report?: import('./completion-report').CompletionReport | null
  report_submitted_at?: string | null
  slot: number
  nanny_id: string
  response: 'pending' | 'accepted'
  completed_at?: string | null
  responded_at?: string | null
  nannies?: Pick<Nanny, 'id' | 'display_name' | 'slug' | 'photo_url' | 'tier'> | null
}

export type NannyApplication = {
  review_feedback?: string | null
  interview_reason?: string | null
  agreement_submitted_name?: string | null
  legacy_nanny_id?: string | null
  legacy_completed_at?: string | null
  decision_version?: number
  agreement_submitted_path?: string | null
  agreement_submitted_at?: string | null
  vetting_checks?: Record<string, boolean>
  vetting_reviewed_at?: string | null
  vetting_reviewed_by?: string | null
  agreement_signed_path?: string | null
  agreement_reviewed_at?: string | null
  agreement_reviewed_by?: string | null
  approval_email_sent_at?: string | null
  id: string
  user_id: string | null
  full_name: string
  date_of_birth: string | null
  phone: string | null
  country_code: string | null
  email: string
  gender: string | null
  languages: string[]
  county: string | null
  town: string | null
  national_id_number: string | null
  kra_pin: string | null
  cogc_status: string | null
  cogc_date: string | null
  experience_years: string | null
  age_groups: string[]
  services: string[]
  bio: string | null
  certifications: string[]
  swimming: string | null
  cooking: string | null
  tutoring: string | null
  driving: string | null
  special_needs: string | null
  available_days: string[]
  earliest_start: string | null
  latest_end: string | null
  working_hours_anytime?: boolean
  willing_to_travel: string | null
  preferred_locations: string[]
  comfortable_pets: string | null
  comfortable_multiple: string | null
  estimated_tier: NannyTier
  status: ApplicationStatus
  admin_notes: string | null
  interview_at: string | null
  consent_background?: boolean
  consent_terms?: boolean
  consent_accuracy?: boolean
  created_at: string
}

export type NannyReference = {
  id: string
  application_id: string
  full_name: string
  relationship: string | null
  employer: string | null
  phone: string | null
  email: string | null
  country_code: string | null
  permission_to_contact: string | null
  sort_order: number
}

export type NannyDocument = {
  id: string
  application_id: string | null
  nanny_id: string | null
  kind: DocumentKind
  storage_path: string
  file_name: string | null
  mime_type: string | null
}

export type WaitlistEntry = {
  id: string
  email: string
  region: string | null
  created_at: string
}

export type ContactMessage = {
  care_service?: string | null
  id: string
  name: string
  email: string
  subject: string | null
  message: string
  created_at: string
}

export type BookingMessageRole = 'parent' | 'nanny' | 'admin'

export type BookingMessage = {
  id: string
  booking_id: string
  sender_id: string | null
  sender_role: BookingMessageRole
  body: string
  created_at: string
}

export type BookingPayload = {
  name?: string
  parentName?: string
  email: string
  phone?: string
  destination: string
  checkIn: string
  checkOut: string
  children?: string
  childrenCount?: string
  youngestAge?: string
  nanniesNeeded?: string
  tier?: string
  notes?: string
  message?: string
  nannyId?: string
  careType?: CareType
  infantCare?: boolean
}
