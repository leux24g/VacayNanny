import { createClient } from '@supabase/supabase-js'
import type { SetupCheck } from './setup-checks'

/** Read-only checks: select zero rows and inspect the Data API's schema document. */
export async function checkDatabase(
  env: Partial<NodeJS.ProcessEnv>,
): Promise<SetupCheck[]> {
  const url = env.NEXT_PUBLIC_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key)
    return [
      {
        name: 'Supabase schema',
        status: 'pending',
        detail: 'Configure the project URL and server key to inspect its schema.',
      },
    ]
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) =>
        fetch(input, { ...init, signal: AbortSignal.timeout(10000) }),
    },
  })
  const requirements = [
    [
      'Payment ledger',
      'payment_attempts',
      'id,booking_id,reference,amount_subunit,currency,status',
    ],
    [
      'Booking payment fields',
      'bookings',
      'payment_status,paid_at,guest_access_token_hash',
    ],
    [
      'Signed agreements',
      'nanny_applications',
      'agreement_signed_path,agreement_reviewed_at,agreement_reviewed_by,approval_email_sent_at,submission_key,vetting_checks,decision_version,agreement_submitted_path,agreement_submitted_at',
    ],
    [
      'One-time verification',
      'otp_challenges',
      'purpose,code_hash,expires_at,attempts,consumed_at',
    ],
    ['Staff permissions','staff_access','user_id,is_owner,is_active'],
    ['Bank payouts','paystack_settlements','id,status,currency,effective_amount,settlement_date'],
    ['Settlement monitoring','settlement_monitor','id,initialized,last_success_at,last_error,checked_count'],
    ['Staff invitations','staff_invitations','id,email,expires_at,revoked_at,accepted_at'],
    ['Official correspondence','enquiry_correspondence','id,actor_id,job_id,accepted_at'],
    ['Application review workflow','nanny_applications','review_feedback,interview_reason,agreement_submitted_name,working_hours_anytime'],
    ['Structured care requests','contact_messages','childcare_details'],
    ['Child ages','bookings','children_ages'],
    ['Existing nanny onboarding','nanny_applications','legacy_nanny_id,legacy_completed_at'],
    ['Accepted agreement copies','nanny_agreement_records','id,application_id,version,accepted_at,document_path,pdf_sha256'],
    ['Nanny payouts','nanny_payouts','id,nanny_id,gross_subunit,commission_subunit,nanny_subunit,status,due_at,paid_at'],
    ['Booking commercial terms','bookings','commission_bps,commercial_terms_version'],
    ['Agreement acceptance', 'nanny_agreement_acceptances', 'application_id,version,document_sha256,signer_name,accepted_at'],
    ['Care completion', 'booking_assignments', 'completed_at,completion_report,report_submitted_at'],
    ['Worker monitoring','workflow_worker_runs','id,started_at,finished_at,status,processed,failed'],
    ['Booking workflow', 'bookings', 'version,match_expires_at'],
    ['Nanny moderation', 'nannies', 'is_suspended,suspension_reason'],
    ['Care team assignments', 'booking_assignments', 'booking_id,slot,nanny_id,response'],
    ['Care reservations', 'booking_care_slots', 'booking_id,nanny_id,care_date'],
    [
      'Specialist quotes',
      'contact_messages',
      'care_service,care_status,assigned_to,quote_version,quote_expires_at',
    ],
    ['Notification queue', 'workflow_jobs', 'kind,status,available_at,lease_token,delivery_started_at,delivery_accepted_at'],
    ['Operations follow-ups', 'ops_tasks', 'kind,status,assigned_to,due_at,resolved_at'],
  ]
  const checks = await Promise.all(
    requirements.map(async ([name, table, columns]): Promise<SetupCheck> => {
      try {
        const { error } = await db.from(table).select(columns).limit(0)
        return {
          name,
          status: error ? 'pending' : 'ready',
          detail: error
            ? 'The required schema is missing or inaccessible; review the migration and server permissions.'
            : 'Required columns are accessible. No records were downloaded.',
        }
      } catch {
        return {
          name,
          status: 'pending',
          detail: 'The database endpoint could not be checked.',
        }
      }
    }),
  )
  try {
    const response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: 'application/openapi+json',
      },
      signal: AbortSignal.timeout(10000),
    })
    const schema = response.ok ? await response.json() : null
    const present =
      schema?.paths?.['/rpc/create_booking_payment'] &&
      schema?.paths?.['/rpc/settle_booking_payment']
    const workflows = [
      'claim_settlement_scan','commit_settlement_scan','fail_settlement_scan',
      'staff_permissions','is_owner','bootstrap_workspace_owner','invite_staff','accept_staff_invitation','manage_staff_access','update_ops_task','stage_nanny_agreement','save_application_corrections','queue_enquiry_reply',
      'record_email_otp_session',
      'has_email_otp_session',
      'issue_otp_challenge',
      'consume_otp_challenge',
      'otp_email_user',
      'commit_booking_mutation',
      'save_complete_application',
      'claim_nanny_applications',
      'update_care_enquiry',
      'accept_care_quote',
      'claim_workflow_jobs',
      'run_workflow_automation',
      'nanny_signup_application',
      'nanny_agreement_is_current',
      'accept_nanny_agreement',
      'submit_nanny_signed_agreement',
      'add_nanny_document',
      'update_nanny_photo',
      'nanny_qualifies_for_work',
      'begin_existing_onboarding',
      'complete_existing_application',
      'operations_health',
      'save_care_completion_report',
      'workflow_queue_health',
      'retry_workflow_job',
      'begin_workflow_email_delivery',
      'confirm_workflow_email_delivery',
    ].every((name) => schema?.paths?.[`/rpc/${name}`])
    checks.push({
      name: 'Workflow functions',
      status: workflows ? 'ready' : 'pending',
      detail: workflows
        ? 'Workflow functions appear in the server API schema; none were invoked.'
        : 'Workflow functions are missing or inaccessible; verify the coordinated migration.',
    })
    checks.push({
      name: 'Payment functions',
      status: present ? 'ready' : 'pending',
      detail: present
        ? 'Both payment functions appear in the server API schema; neither was invoked.'
        : 'Payment functions are missing, inaccessible, or schema discovery is disabled. Verify through SQL.',
    })
  } catch {
    checks.push({
      name: 'Workflow functions',
      status: 'pending',
      detail: 'The server API schema could not be checked.',
    })
    checks.push({
      name: 'Payment functions',
      status: 'pending',
      detail: 'The server API schema could not be checked.',
    })
  }
  return checks
}
