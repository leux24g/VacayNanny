import {isWorkspaceOwner, operationalRecord} from '@/lib/admin-permissions'
import type { OpsTask, FailedJob } from '@/components/AdminWorkflowTasks'
import { requireProfile } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase/service'
import AdminClient from './AdminClient'
import { advanceDueBookings } from '@/lib/booking-ops'
import { getAdminCatalog } from '@/lib/catalog-data'
import { loadRegisteredAccounts } from '@/lib/registered-accounts'
import { loadOpsTasks } from '@/lib/ops-tasks'
import type { PaymentAttempt } from '@/lib/paystack'
import type { SettlementOverview } from '@/lib/settlement-types'
import { loadSettlementOverview } from '@/lib/paystack-settlements'
import type { SiteCatalog } from '@/lib/catalog'
import type {
  Booking,
  ContactMessage,
  Destination,
  Nanny,
  NannyApplication,
  RegisteredAccount,
  Review,
  WaitlistEntry,
} from '@/lib/types'

export const metadata = { title: 'Admin | VacayNanny' }

export default async function AdminPage() {
  const admin = await requireProfile(['admin'])
  const isOwner = isWorkspaceOwner(admin)
  let applications: NannyApplication[] = []
  let bookings: Booking[] = []
  let nannies: Nanny[] = []
  let reviews: Review[] = []
  let contactMessages: ContactMessage[] = []
  let waitlist: WaitlistEntry[] = []
  let destinations: Destination[] = []
  let accounts: RegisteredAccount[] = []
  let adminCatalog: SiteCatalog | null = null
  let payments: PaymentAttempt[] = []
  let settlements: SettlementOverview | null = null
  let tasks: OpsTask[] = []
  let failedJobs: FailedJob[] = []
  let queueHealth: import('@/components/AdminWorkflowTasks').QueueHealth | null = null
  let dataError: string | null = null
  try {
    const supabase = createServerClient()
    await advanceDueBookings(supabase)
    const records = await Promise.all([
      supabase
        .from('nanny_applications')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase
        .from('bookings')
        .select(
          '*,booking_assignments(slot,nanny_id,response,completed_at,completion_report,report_submitted_at,nannies(id,display_name,slug,photo_url,tier))',
        )
        .order('created_at', { ascending: false }),
      supabase.from('nannies').select('*').order('display_name'),
      supabase
        .from('reviews')
        .select('*, nannies(id, display_name, slug)')
        .order('created_at', { ascending: false }),
      supabase
        .from('contact_messages')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase.from('waitlist').select('*').order('created_at', { ascending: false }),
      supabase.from('destinations').select('*').order('sort_order').order('name'),
    ])
    if (records.some(result => result.error)) throw new Error('Some operational records could not be loaded.')
    const [
      { data: apps },
      { data: books },
      { data: nannyRows },
      { data: reviewRows },
      { data: contactRows },
      { data: waitlistRows },
      { data: destRows },
    ] = records
    applications = (apps || []) as NannyApplication[]
    bookings = (books || []) as Booking[]
    nannies = ((nannyRows || []) as Nanny[]).map(n=>({...n,review_status:applications.find(a=>a.id===n.application_id)?.status}))
    reviews = ((reviewRows || []) as Review[]).sort(
      (a, b) => Number(a.is_published) - Number(b.is_published),
    )
    contactMessages = (contactRows || []) as ContactMessage[]
    waitlist = (waitlistRows || []) as WaitlistEntry[]
    destinations = (destRows || []) as Destination[]
    const health = await supabase.rpc('workflow_queue_health')
    if (health.error) throw new Error('Queue health could not be loaded.')
    queueHealth = health.data
    const [catalog, registered] = await Promise.all([
      getAdminCatalog(supabase),
      loadRegisteredAccounts(supabase),
    ])
    const [taskRows, jobRows] = await Promise.all([
      loadOpsTasks(supabase),
      supabase
        .from('workflow_jobs')
        .select('id,kind,status,attempts,last_error,created_at,delivery_started_at,delivery_accepted_at')
        .eq('status', 'failed')
        .limit(100),
    ])
    if (jobRows.error)
      dataError =
        'Workflow follow-ups could not be loaded. Refresh before relying on the queue status.'
    tasks = taskRows
    failedJobs = (jobRows.data || []) as FailedJob[]
    adminCatalog = catalog
    accounts = registered
    const paymentRows = isOwner ? await supabase
      .from('payment_attempts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200) : {data:[],error:null}
    payments = (paymentRows.data || []) as PaymentAttempt[]
    if (paymentRows.error)
      dataError =
        'Payment records could not be loaded. Check that the payment migration has been applied before collecting payments.'
    if (isOwner) {
      settlements = await loadSettlementOverview(supabase)
    }
  } catch {
    dataError =
      'Some records could not be loaded. Refresh the workspace before making changes.'
  }

  return (
    <AdminClient
      isOwner={isOwner}
      applications={operationalRecord(applications,isOwner)}
      bookings={operationalRecord(bookings,isOwner)}
      nannies={nannies}
      reviews={reviews}
      contactMessages={operationalRecord(contactMessages,isOwner)}
      waitlist={waitlist}
      destinations={destinations}
      accounts={accounts}
      adminId={admin.id}
      adminCatalog={adminCatalog}
      payments={payments}
      settlements={settlements}
      dataError={dataError}
      queueHealth={queueHealth}
      tasks={tasks}
      failedJobs={failedJobs}
    />
  )
}
