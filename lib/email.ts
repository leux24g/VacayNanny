import { sendEmail as sendOrSkip } from '@/lib/email-delivery'
import { SITE_URL, siteUrl, waLink, nannyAssignmentWaHref } from '@/lib/constants'
import {
  applicationReceivedTemplate,
  applicationApprovedTemplate,
  escapeHtml,
  emailLogo,
} from '@/lib/application-email-templates'
import { loadNannyAgreement } from '@/lib/nanny-agreement'

const ADMIN_EMAIL = 'vacaynannybookings@gmail.com'
const FROM_ADDRESS = 'VacayNanny <noreply@vacaynanny.net>'

// ── Shared wrapper ──────────────────────────────────────────────────────────

function htmlWrapper(content: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>VacayNanny</title>
</head>
<body style="margin:0;padding:0;background:#FFF8EF;font-family:'Helvetica Neue',Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#FFF8EF;padding:40px 20px;">
  <tr><td align="center">
    <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#FFFCF7;border-radius:16px;overflow:hidden;border:1px solid rgba(23,50,77,0.08);">

      <!-- Header -->
      <tr>
        <td style="background:#edf0e7;padding:32px 40px;border-bottom:1px solid rgba(23,50,77,0.07);">
          ${emailLogo()}
        </td>
      </tr>

      <!-- Body -->
      <tr>
        <td style="padding:36px 40px;color:#17324D;">
          ${content}
        </td>
      </tr>

      <!-- Footer -->
      <tr>
        <td style="padding:24px 40px;border-top:1px solid rgba(23,50,77,0.07);background:rgba(0,0,0,0.2);">
          <p style="margin:0;font-size:12px;color:rgba(23,50,77,0.3);line-height:1.6;">
            VacayNanny · Trusted holiday childcare across East Africa &amp; beyond<br>
            +254 796 930 612 · <a href="mailto:vacaynannybookings@gmail.com" style="color:#E8714A;text-decoration:none;">vacaynannybookings@gmail.com</a>
          </p>
        </td>
      </tr>

    </table>
  </td></tr>
</table>
</body>
</html>`
}

function badge(label: string, color: string): string {
  return `<span style="display:inline-block;background:${color};color:#17324D;font-size:11px;font-weight:700;padding:3px 10px;border-radius:20px;letter-spacing:0.5px;text-transform:uppercase;">${label}</span>`
}

function row(label: string, value: string, markup = false): string {
  return `<tr>
    <td style="padding:8px 0;border-bottom:1px solid rgba(23,50,77,0.05);font-size:13px;color:rgba(23,50,77,0.45);width:40%;vertical-align:top;">${label}</td>
    <td style="padding:8px 0 8px 16px;border-bottom:1px solid rgba(23,50,77,0.05);font-size:13px;color:#17324D;vertical-align:top;">${markup ? value : escapeHtml(value || 'Not provided')}</td>
  </tr>`
}

function section(title: string, rows: string): string {
  return `<div style="margin-bottom:28px;">
    <p style="margin:0 0 12px;font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#E8714A;">${title}</p>
    <table width="100%" cellpadding="0" cellspacing="0">${rows}</table>
  </div>`
}

// ── BOOKING emails ──────────────────────────────────────────────────────────

export async function sendBookingEmails(data: {
  parentName: string
  email: string
  phone: string
  destination: string
  checkIn: string
  checkOut: string
  childrenAges: string
  tier: string
  message: string
  trackingUrl?: string
}) {
  const tierColors: Record<string, string> = {
    Basic: '#a0663a',
    Professional: '#56687a',
    Elite: '#c9963a',
  }
  const tierColor = tierColors[data.tier] ?? '#E8714A'

  // ── Confirmation to parent ──
  const parentHtml = htmlWrapper(`
    <h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;font-weight:700;color:#17324D;">
      Booking Request Received ✓
    </h2>
    <p style="margin:0 0 28px;font-size:15px;color:rgba(23,50,77,0.6);line-height:1.6;">
      Hi ${escapeHtml(data.parentName)}, we've received your request. We’ll review your plans and share a proposed nanny for you to accept. Payment follows after the match is accepted, before care starts.
    </p>

    ${section(
      'Your booking details',
      row('Destination', data.destination) +
        row('Check-in', data.checkIn) +
        row('Check-out', data.checkOut) +
        row('Children', data.childrenAges) +
        row('Tier', `${badge(escapeHtml(data.tier), tierColor)}`, true) +
        (data.message ? row('Notes', data.message) : ''),
    )}

    <div style="background:rgba(232,113,74,0.08);border:1px solid rgba(232,113,74,0.2);border-radius:12px;padding:20px 24px;margin-bottom:28px;">
      <p style="margin:0 0 6px;font-size:14px;font-weight:600;color:#17324D;">What happens next?</p>
      <p style="margin:0;font-size:13px;color:rgba(23,50,77,0.6);line-height:1.7;">
        We review available nannies at your destination.<br>
        We match you with a suitable nanny for your family.<br>
        Review your proposed nanny and accept the match, then pay before care starts.
      </p>
    </div>

    ${data.trackingUrl ? `<p><a href="${data.trackingUrl}" style="color:#F27C70">View and manage your booking securely →</a></p><p>Keep this link private. You can accept your nanny match and pay here without creating an account.</p>` : ''}
    <p style="margin:0;font-size:13px;color:rgba(23,50,77,0.45);">
      Questions? WhatsApp us at <a href="https://wa.me/254796930612" style="color:#E8714A;text-decoration:none;">+254 796 930 612</a> anytime.
    </p>
  `)

  // ── Admin notification ──
  const adminHtml = htmlWrapper(`
    <h2 style="margin:0 0 4px;font-family:Georgia,serif;font-size:22px;font-weight:700;color:#17324D;">
      New Booking Request
    </h2>
    <p style="margin:0 0 28px;font-size:13px;color:rgba(23,50,77,0.45);">Submitted just now: action required.</p>

    ${section(
      'Parent details',
      row('Name', data.parentName) +
        row(
          'Email',
          `<a href="mailto:${data.email}" style="color:#E8714A;">${data.email}</a>`,
        ) +
        row(
          'Phone',
          `<a href="https://wa.me/${data.phone.replace(/\D/g, '')}" style="color:#E8714A;">${data.phone}</a>`,
        ),
    )}

    ${section(
      'Booking details',
      row('Destination', data.destination) +
        row('Check-in', data.checkIn) +
        row('Check-out', data.checkOut) +
        row('Children', data.childrenAges) +
        row('Tier', `${badge(escapeHtml(data.tier), tierColor)}`, true) +
        (data.message ? row('Notes', data.message) : ''),
    )}
  `)

  const [parentResult, adminResult] = await Promise.all([
    sendOrSkip({
      from: FROM_ADDRESS,
      to: data.email,
      subject: `Your VacayNanny booking request: ${data.destination}`,
      html: parentHtml,
    }),
    sendOrSkip({
      from: FROM_ADDRESS,
      to: ADMIN_EMAIL,
      subject: `[Booking] ${data.parentName} → ${data.destination} (${data.tier})`,
      html: adminHtml,
    }),
  ])

  if (parentResult.error) console.error('Parent booking email error:', parentResult.error)
  if (adminResult.error) console.error('Admin booking email error:', adminResult.error)
}

// ── NANNY APPLICATION emails ────────────────────────────────────────────────

export async function sendApplicationEmails(data: {
  fullName: string
  email: string
  phone: string
  county: string
  town: string
  experienceYears: string
  cogcStatus: string
  certifications: string[]
  services: string[]
  ageGroups: string[]
  ref1Name: string
  ref2Name: string
  willingToTravel: string
}) {
  const certs = data.certifications?.length
    ? data.certifications.join(', ')
    : 'None listed'
  const services = data.services?.length ? data.services.join(', ') : 'None listed'
  const ageGroups = data.ageGroups?.length ? data.ageGroups.join(', ') : 'None listed'

  const travelLabels: Record<string, string> = {
    kenya: 'Anywhere in Kenya',
    international: 'International too',
    county: 'Within county only',
    local: 'Local only',
  }

  // ── Confirmation to nanny ──
  const receipt = applicationReceivedTemplate(data.fullName)
  const nannyHtml = receipt.html

  // ── Admin notification ──
  const adminHtml = htmlWrapper(`
    <h2 style="margin:0 0 4px;font-family:Georgia,serif;font-size:22px;font-weight:700;color:#17324D;">
      New Nanny Application
    </h2>
    <p style="margin:0 0 28px;font-size:13px;color:rgba(23,50,77,0.45);">Submitted just now: review required.</p>

    ${section(
      'Personal details',
      row('Full name', data.fullName) +
        row(
          'Email',
          `<a href="mailto:${data.email}" style="color:#E8714A;">${data.email}</a>`,
        ) +
        row('Phone', data.phone) +
        row('Location', `${data.town}, ${data.county}`),
    )}

    ${section(
      'Experience & skills',
      row('Years experience', data.experienceYears) +
        row('Age groups', ageGroups) +
        row('Services', services) +
        row('Certifications', certs) +
        row('Good Conduct', data.cogcStatus) +
        row('Travel', travelLabels[data.willingToTravel] ?? data.willingToTravel),
    )}

    ${section(
      'References',
      row('Reference 1', data.ref1Name) + row('Reference 2', data.ref2Name),
    )}

    <a href="${SITE_URL}/admin" style="display:inline-block;background:#E8714A;color:#17324D;border-radius:50px;padding:12px 28px;font-size:14px;font-weight:600;text-decoration:none;margin-top:8px;">
      View in admin →
    </a>
  `)

  const [nannyResult, adminResult] = await Promise.all([
    sendOrSkip({
      from: FROM_ADDRESS,
      to: data.email,
      subject: 'Your VacayNanny application has been received',
      html: nannyHtml,
      text: receipt.text,
    }),
    sendOrSkip({
      from: FROM_ADDRESS,
      to: ADMIN_EMAIL,
      subject: `[Application] ${data.fullName}: ${data.county}`,
      html: adminHtml,
    }),
  ])

  if (nannyResult.error)
    console.error('Nanny application email error:', nannyResult.error)
  if (adminResult.error)
    console.error('Admin application email error:', adminResult.error)
}

export async function sendApplicationStatusEmail(data: {
  decisionVersion?:number
  fullName: string
  email: string
  status: 'approved' | 'rejected' | 'changes_requested'
  slug?: string | null
  notes?: string | null
  applicationId?: string
  needsSafeguarding?: boolean
}) {
  const approved = data.status === 'approved'
  const content = data.status === 'changes_requested' ? {
    html: htmlWrapper(`<h2>Updates needed to your application</h2><p>Hi ${escapeHtml(data.fullName)}, please update the following information:</p><p>${escapeHtml(data.notes || '').replaceAll('\n','<br>')}</p><p><a href="${siteUrl('/nanny')}">Open your application</a></p>`),
    text: `Hi ${data.fullName}, please update your application:\n${data.notes || ''}\n${siteUrl('/nanny')}`,
  } : approved
    ? applicationApprovedTemplate(data.fullName)
    : {
        html: htmlWrapper(
          `<h2>Application update</h2><p>Hi ${escapeHtml(data.fullName)}, we are not able to approve your application at this time.</p><p>Please contact vacaynannybookings@gmail.com if you have questions.</p>`,
        ),
        text: `Hi ${escapeHtml(data.fullName)}, we are not able to approve your application at this time. Please contact vacaynannybookings@gmail.com if you have questions.`,
      }
  const attachments = approved ? [await loadNannyAgreement()] : undefined
  const result = await sendOrSkip({
    from: FROM_ADDRESS,
    to: data.email,
    replyTo: ADMIN_EMAIL,
    subject: approved
      ? 'Your VacayNanny application is approved: agreement to sign'
      : 'Update on your VacayNanny application',
    ...content,
    attachments,
    applicationApprovalId: approved ? data.applicationId : undefined,
    applicationStatus:data.applicationId ? {id:data.applicationId,status:data.status,version:data.decisionVersion} : undefined,
  })
  if (result.error)
    throw new Error(
      'The application was saved, but the email could not be sent. Please retry.',
    )
}

export async function sendProfileActivatedEmail(data: {
  fullName: string
  email: string
  slug: string
}) {
  const result = await sendOrSkip({
    from: FROM_ADDRESS,
    to: data.email,
    replyTo: ADMIN_EMAIL,
    subject: 'Your VacayNanny profile is now live',
    html: htmlWrapper(
      `<h2>Welcome to VacayNanny</h2><p>Hi ${escapeHtml(data.fullName)}, your signed agreement has been reviewed and your profile is now live.</p><p><a href="${siteUrl(`/nannies/${data.slug}`)}">View your profile</a></p>`,
    ),
  })
  if (result.error)
    throw new Error('Profile activated, but the notification could not be sent.')
}

export async function sendInterviewInviteEmail(data: {
  fullName: string
  email: string
  whenLabel: string
  notes?: string | null
}) {
  const html = htmlWrapper(`
    <h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;font-weight:700;color:#17324D;">Interview scheduled</h2>
    <p style="margin:0 0 28px;font-size:15px;color:rgba(23,50,77,0.6);line-height:1.6;">
      Hi ${escapeHtml(data.fullName)}, our vetting team would like to speak with you on <strong style="color:#17324D;">${escapeHtml(data.whenLabel)} (East Africa Time)</strong>.
    </p>
    ${data.notes ? `<p style="margin:0 0 16px;font-size:14px;color:rgba(23,50,77,0.65);line-height:1.6;">${escapeHtml(data.notes)}</p>` : ''}
    <p style="margin:0;font-size:13px;color:rgba(23,50,77,0.45);">
      We'll confirm the video or phone details by WhatsApp. Questions? Message us at
      <a href="${waLink('Hi VacayNanny, I have a question about my interview.')}" style="color:#E8714A;text-decoration:none;">+254 796 930 612</a>.
    </p>
  `)
  const result = await sendOrSkip({
    from: FROM_ADDRESS,
    to: data.email,
    subject: `VacayNanny interview: ${data.whenLabel}`,
    html,
  })
  if (result.error) console.error('Interview invite email error:', result.error)
}

// ── Booking lifecycle emails ────────────────────────────────────────────────

export type BookingEmailEvent =
  | 'matched'
  | 'nanny_accepted'
  | 'nanny_declined'
  | 'parent_confirmed'
  | 'confirmed'
  | 'rescheduled'
  | 'cancelled'
  | 'replacement_started'
  | 'replacement_assigned'
  | 'replacement_refunded'
  | 'in_progress'
  | 'completed'

export type BookingMailContext = {
  additionalNannies?: Array<{ name: string; email: string }>
  parentName: string
  parentEmail: string
  nannyName?: string | null
  nannyEmail?: string | null
  nannyPhone?: string | null
  extraNannyName?: string | null
  extraNannyEmail?: string | null
  destination: string
  checkIn: string
  checkOut: string
  careType: string
  status: string
  totalKes?: number | null
  refundPercent?: number | null
  note?: string | null
}

function bookingDetails(ctx: BookingMailContext): string {
  return section(
    'Booking',
    row('Destination', ctx.destination) +
      row('Check-in', ctx.checkIn) +
      row('Check-out', ctx.checkOut) +
      row('Care', ctx.careType) +
      row('Nanny', ctx.nannyName || 'To be matched') +
      (ctx.totalKes != null
        ? row('Estimate', `KES ${ctx.totalKes.toLocaleString('en-KE')}`)
        : '') +
      (ctx.note ? row('Note', ctx.note) : ''),
  )
}

function nannyActionCta(nannyLink: string): string {
  return `<p style="margin:16px 0;"><a href="${nannyLink}" style="display:inline-block;background:#E8714A;color:#17324D;border-radius:50px;padding:12px 24px;font-size:14px;font-weight:600;text-decoration:none;">Accept or decline →</a></p>
    <p style="margin:0;font-size:13px;color:rgba(23,50,77,0.45);">Prefer WhatsApp? Message us at <a href="${waLink('Hi VacayNanny, I got a placement assignment.')}" style="color:#E8714A;text-decoration:none;">+254 796 930 612</a></p>`
}

function adminNannyWhatsAppCta(ctx: BookingMailContext): string {
  const href = nannyAssignmentWaHref(ctx.nannyPhone, null, {
    nannyName: ctx.nannyName || 'there',
    destination: ctx.destination,
    checkIn: ctx.checkIn,
    checkOut: ctx.checkOut,
  })
  if (!href) {
    return `<p style="margin:0 0 16px;font-size:13px;color:rgba(23,50,77,0.45);">No nanny phone is on file. Use email only. ${ctx.nannyEmail ? `Emailed ${ctx.nannyEmail}.` : 'No nanny email either.'}</p>`
  }
  return `<p style="margin:0 0 16px;"><a href="${href}" style="display:inline-block;background:#25D366;color:#17324D;border-radius:50px;padding:12px 24px;font-size:14px;font-weight:600;text-decoration:none;">WhatsApp ${ctx.nannyName || 'nanny'} →</a></p>`
}

function eventCopy(
  event: BookingEmailEvent,
  ctx: BookingMailContext,
): {
  parentSubject: string
  parentBody: string
  nannySubject: string
  nannyBody: string
  adminSubject: string
  adminBody: string
  extraSubject?: string
  extraBody?: string
} {
  const familyLink = siteUrl('/account')
  const nannyLink = siteUrl('/nanny')
  const adminLink = siteUrl('/admin')
  const details = bookingDetails(ctx)

  switch (event) {
    case 'matched':
      return {
        parentSubject: `We've received your request: ${ctx.nannyName || 'a nanny'} proposed for ${ctx.destination}`,
        parentBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Request received</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">Hi ${ctx.parentName}, we've received your booking request and proposed ${ctx.nannyName || 'a VacayNanny'} for your trip. Open your account to confirm the match.</p>
          ${details}
          <p><a href="${familyLink}" style="color:#E8714A;">Confirm in your account →</a></p>`,
        nannySubject: `New placement proposed: ${ctx.destination}`,
        nannyBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">You've been assigned</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">Hi ${ctx.nannyName || 'there'}, please accept or decline this placement in your dashboard.</p>
          ${details}
          ${nannyActionCta(nannyLink)}`,
        adminSubject: `[Ping nanny] ${ctx.nannyName || 'nanny'} → ${ctx.destination}`,
        adminBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:22px;color:#17324D;">WhatsApp the nanny</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">Assignment email went to ${ctx.nannyEmail || 'no email on file'}. Tap below to ping them on WhatsApp.</p>
          ${adminNannyWhatsAppCta(ctx)}${details}<p><a href="${adminLink}" style="color:#E8714A;">Open admin →</a></p>`,
      }
    case 'nanny_accepted':
      return {
        parentSubject: `${ctx.nannyName || 'Your nanny'} accepted: confirm to lock the dates`,
        parentBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Nanny accepted</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">${ctx.nannyName || 'Your nanny'} accepted the placement. Confirm in your account to lock it in.</p>
          ${details}
          <p><a href="${familyLink}" style="color:#E8714A;">Confirm match →</a></p>`,
        nannySubject: `You accepted ${ctx.destination}`,
        nannyBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Accepted</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">We'll email you once the family confirms.</p>${details}`,
        adminSubject: `[Accepted] ${ctx.nannyName || 'Nanny'} accepted ${ctx.parentName}`,
        adminBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:22px;color:#17324D;">Nanny accepted</h2>${details}`,
      }
    case 'nanny_declined':
      return {
        parentSubject: `We're rematching your ${ctx.destination} booking`,
        parentBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Rematching</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">The proposed nanny isn't available. Our team is matching someone else and will update you shortly.</p>${details}`,
        nannySubject: `Assignment declined: ${ctx.destination}`,
        nannyBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Declined</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">We recorded that you declined this placement.</p>${details}`,
        adminSubject: `[Declined] Rematch needed for ${ctx.parentName}`,
        adminBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:22px;color:#17324D;">Nanny declined</h2>${details}<p><a href="${adminLink}" style="color:#E8714A;">Rematch in admin →</a></p>`,
        extraSubject: `Assignment declined: ${ctx.destination}`,
        extraBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Declined</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">We recorded that you declined this placement.</p>${details}`,
      }
    case 'parent_confirmed':
      return {
        parentSubject: `You confirmed ${ctx.nannyName || 'your nanny'}: waiting on acceptance`,
        parentBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">You confirmed</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">We'll lock the booking as soon as ${ctx.nannyName || 'your nanny'} accepts.</p>${details}`,
        nannySubject: `Family confirmed: please accept ${ctx.destination}`,
        nannyBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Family confirmed</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">${ctx.parentName} confirmed this match. Accept in your dashboard to lock it in.</p>
          ${details}${nannyActionCta(nannyLink)}`,
        adminSubject: `[Family confirmed] ${ctx.parentName} / ${ctx.destination}`,
        adminBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:22px;color:#17324D;">Family confirmed</h2>${details}`,
      }
    case 'confirmed':
      return {
        parentSubject: `Booking confirmed: ${ctx.destination}`,
        parentBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">You're booked</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">${ctx.nannyName || 'Your nanny'} is confirmed for your trip.</p>${details}
          <p><a href="${familyLink}" style="color:#E8714A;">View booking →</a></p>`,
        nannySubject: `Placement confirmed: ${ctx.destination}`,
        nannyBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Confirmed</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">This placement is locked in. See dates on your dashboard calendar.</p>${details}`,
        adminSubject: `[Confirmed] ${ctx.parentName} × ${ctx.nannyName || 'nanny'}`,
        adminBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:22px;color:#17324D;">Booking confirmed</h2>${details}`,
      }
    case 'rescheduled':
      return {
        parentSubject: `Dates updated: ${ctx.destination}`,
        parentBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Rescheduled</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">Your booking dates were updated.</p>${details}`,
        nannySubject: `Dates changed: ${ctx.destination}`,
        nannyBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Dates changed</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">Please check the new dates on your calendar.</p>${details}`,
        adminSubject: `[Rescheduled] ${ctx.parentName}: ${ctx.checkIn} → ${ctx.checkOut}`,
        adminBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:22px;color:#17324D;">Rescheduled</h2>${details}`,
      }
    case 'cancelled':
      return {
        parentSubject: `Booking cancelled: ${ctx.destination}`,
        parentBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Cancelled</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">Your booking was cancelled. Refund: ${ctx.refundPercent ?? 0}% of the booking fee per our policy.</p>${details}`,
        nannySubject: `Placement cancelled: ${ctx.destination}`,
        nannyBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Cancelled</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">This placement is no longer on your calendar.</p>${details}`,
        adminSubject: `[Cancelled] ${ctx.parentName}: ${ctx.refundPercent ?? 0}% refund`,
        adminBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:22px;color:#17324D;">Cancelled</h2>${details}`,
      }
    case 'replacement_started':
      return {
        parentSubject: `We're placing a replacement nanny within 2 hours`,
        parentBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Replacement in progress</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">Your nanny can't make this placement. We guarantee a replacement within 2 hours, or we refund the booking fee.</p>${details}`,
        nannySubject: `You've been taken off ${ctx.destination}`,
        nannyBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Replacement started</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">This placement was released from your calendar.</p>${details}`,
        adminSubject: `[Replacement SLA] ${ctx.parentName}: 2 hours`,
        adminBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:22px;color:#17324D;">Replacement clock started</h2>
          <p style="color:rgba(23,50,77,0.65);">Assign a new nanny within 2 hours or refund the booking fee.</p>${details}
          <p><a href="${adminLink}" style="color:#E8714A;">Assign replacement →</a></p>`,
        extraSubject: `You've been taken off ${ctx.destination}`,
        extraBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Replacement started</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">This placement was released from your calendar.</p>${details}`,
      }
    case 'replacement_assigned':
      return {
        parentSubject: `Replacement nanny proposed: ${ctx.nannyName || 'VacayNanny'}`,
        parentBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Replacement proposed</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">Please confirm ${ctx.nannyName || 'your new nanny'} in your account.</p>
          ${details}<p><a href="${familyLink}" style="color:#E8714A;">Confirm replacement →</a></p>`,
        nannySubject: `Replacement placement: ${ctx.destination}`,
        nannyBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Replacement assignment</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">Please accept or decline this coverage placement.</p>
          ${details}${nannyActionCta(nannyLink)}`,
        adminSubject: `[Ping replacement] ${ctx.nannyName || 'nanny'} → ${ctx.parentName}`,
        adminBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:22px;color:#17324D;">Replacement assigned: WhatsApp them</h2>
          ${adminNannyWhatsAppCta(ctx)}${details}<p><a href="${adminLink}" style="color:#E8714A;">Open admin →</a></p>`,
      }
    case 'replacement_refunded':
      return {
        parentSubject: `Booking fee refunded: ${ctx.destination}`,
        parentBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Guarantee applied</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">We couldn't place a replacement nanny in time. Your booking fee is refunded in full.</p>${details}`,
        nannySubject: `Placement closed: ${ctx.destination}`,
        nannyBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Closed</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">This placement was closed under the replacement guarantee.</p>${details}`,
        adminSubject: `[Guarantee refund] ${ctx.parentName}: 100%`,
        adminBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:22px;color:#17324D;">Replacement guarantee refunded</h2>${details}`,
      }
    case 'in_progress':
      return {
        parentSubject: `Your nanny placement has started: ${ctx.destination}`,
        parentBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Placement started</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">${ctx.nannyName || 'Your nanny'} is now on assignment. Message them in your <a href="${familyLink}" style="color:#E8714A;">booking thread</a> if you need anything, or request a replacement from your account.</p>${details}`,
        nannySubject: `Placement in progress: ${ctx.destination}`,
        nannyBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">In progress</h2>${details}`,
        adminSubject: `[In progress] ${ctx.parentName}: ${ctx.destination}`,
        adminBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:22px;color:#17324D;">In progress</h2>${details}`,
      }
    case 'completed':
      return {
        parentSubject: `Thanks for booking VacayNanny: ${ctx.destination}`,
        parentBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Completed</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">We hope the placement went smoothly. You can leave a review and keep using the booking thread from <a href="${familyLink}" style="color:#E8714A;">your account</a>.</p>${details}`,
        nannySubject: `Placement completed: ${ctx.destination}`,
        nannyBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">Completed</h2>
          <p style="color:rgba(23,50,77,0.65);line-height:1.6;">This placement is complete. Payouts are processed by VacayNanny after completed bookings.</p>${details}`,
        adminSubject: `[Completed] ${ctx.parentName}: ${ctx.destination}`,
        adminBody: `<h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:22px;color:#17324D;">Completed</h2>${details}`,
      }
    default: {
      const _never: never = event
      return _never
    }
  }
}

const ADMIN_NOTIFY_EVENTS: ReadonlySet<BookingEmailEvent> = new Set([
  'matched',
  'nanny_declined',
  'replacement_started',
  'replacement_assigned',
  'replacement_refunded',
  'cancelled',
])

const NANNY_ACTION_EVENTS: ReadonlySet<BookingEmailEvent> = new Set([
  'matched',
  'replacement_assigned',
  'parent_confirmed',
])

export async function notifyBookingEvent(
  event: BookingEmailEvent,
  ctx: BookingMailContext,
) {
  const safeCtx = { ...ctx }
  for (const key of [
    'parentName',
    'nannyName',
    'extraNannyName',
    'destination',
    'careType',
    'note',
  ] as const) {
    const value = ctx[key]
    if (value) safeCtx[key] = escapeHtml(value)
  }
  const copy = eventCopy(event, safeCtx)
  const wrapped = (html: string) => htmlWrapper(html)
  const sends = [
    sendOrSkip({
      from: FROM_ADDRESS,
      to: ctx.parentEmail,
      subject: copy.parentSubject,
      html: wrapped(copy.parentBody),
    }),
  ]
  if (ADMIN_NOTIFY_EVENTS.has(event)) {
    sends.push(
      sendOrSkip({
        from: FROM_ADDRESS,
        to: ADMIN_EMAIL,
        subject: copy.adminSubject,
        html: wrapped(copy.adminBody),
      }),
    )
  }
  if (ctx.nannyEmail) {
    sends.push(
      sendOrSkip({
        from: FROM_ADDRESS,
        to: ctx.nannyEmail,
        subject: copy.nannySubject,
        html: wrapped(copy.nannyBody),
      }),
    )
  } else if (NANNY_ACTION_EVENTS.has(event)) {
    console.warn(
      `No nanny email for ${event}: ${ctx.nannyName || 'unassigned'} / ${ctx.destination}`,
    )
  }
  if (
    ctx.extraNannyEmail &&
    ctx.extraNannyEmail !== ctx.nannyEmail &&
    copy.extraSubject &&
    copy.extraBody
  ) {
    sends.push(
      sendOrSkip({
        from: FROM_ADDRESS,
        to: ctx.extraNannyEmail,
        subject: copy.extraSubject,
        html: wrapped(copy.extraBody),
      }),
    )
  }
  for (const nanny of ctx.additionalNannies || []) {
    const individualCopy = eventCopy(event, {
      ...safeCtx,
      nannyName: escapeHtml(nanny.name),
    })
    sends.push(
      sendOrSkip({
        to: nanny.email,
        subject: individualCopy.nannySubject,
        html: wrapped(individualCopy.nannyBody),
      }),
    )
  }
  const results = await Promise.all(sends)
  results.forEach((r, i) => {
    if (r.error) console.error(`Booking lifecycle email ${i} (${event}) failed:`, r.error)
  })
}

export async function sendBookingMessageEmail(data: {
  to: string
  recipientName: string
  senderLabel: string
  destination: string
  preview: string
  inboxPath: '/account' | '/nanny' | '/admin'
}) {
  const html = htmlWrapper(`
    <h2 style="margin:0 0 8px;font-family:Georgia,serif;font-size:24px;color:#17324D;">New message: ${escapeHtml(data.destination)}</h2>
    <p style="color:rgba(23,50,77,0.65);line-height:1.6;">Hi ${escapeHtml(data.recipientName)}, ${data.senderLabel} wrote in your VacayNanny booking thread:</p>
    <p style="margin:16px 0;padding:16px;background:rgba(23,50,77,0.05);border-radius:12px;color:#17324D;line-height:1.6;">${escapeHtml(data.preview)}</p>
    <p><a href="${siteUrl(data.inboxPath)}" style="color:#E8714A;">Open the thread →</a></p>
  `)
  const result = await sendOrSkip({
    from: FROM_ADDRESS,
    to: data.to,
    subject: `New booking message: ${data.destination}`,
    html,
  })
  if (result.error) console.error('Booking message email failed:', result.error)
}
