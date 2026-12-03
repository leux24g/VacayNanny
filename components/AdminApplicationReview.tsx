'use client'
import { workingHoursSummary } from '@/lib/working-hours'

import {applicationStatusLabel} from '@/lib/application-status'
import {clientFetch} from '@/lib/client-request'

import { useState } from 'react'
import EnquiryReplies from './EnquiryReplies'
import AdminAgreementEvidence from '@/components/AdminAgreementEvidence'
import type { AgreementSummary } from '@/lib/nanny-onboarding'
import MediaImage from '@/components/MediaImage'
import DatePicker from '@/components/DatePicker'
import { useRouter } from 'next/navigation'
import {
  cogcLabel,
  documentKindLabel,
  formatNairobiInterview,
  isPdf,
  isPreviewableImage,
  joinList,
  multipleChildrenLabel,
  toNairobiDatetimeLocal,
  travelLabel,
} from '@/lib/application-docs'
import { waLinkTo } from '@/lib/constants'
import type {
  ApplicationStatus,
  NannyApplication,
  NannyDocument,
  NannyReference,
} from '@/lib/types'

const APP_STATUSES: ApplicationStatus[] = [
  'pending',
  'reviewing',
  'changes_requested',
  'approved',
  'rejected',
]

function fileHref(applicationId: string, docId: string, download = false) {
  return `/api/admin/applications/${applicationId}/files/${docId}${download ? '?download=1' : ''}`
}

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="review-row">
      <span className="review-key">{label}</span>
      <span className="review-val">{value || 'Not provided'}</span>
    </div>
  )
}

export default function AdminApplicationReview({
  isOwner = false,
  application,
  references,
  documents,
  acceptance = null,
}: {
  isOwner?: boolean
  application: NannyApplication
  references: NannyReference[]
  documents: NannyDocument[]
  acceptance?: AgreementSummary | null
}) {
  const router = useRouter()
  const [checks, setChecks] = useState<Record<string, boolean>>(
    application.vetting_checks || {},
  )
  const [reviewedTier, setReviewedTier] = useState(application.estimated_tier)
  const [notes, setNotes] = useState(application.admin_notes || '')
  const [interviewAt, setInterviewAt] = useState(
    toNairobiDatetimeLocal(application.interview_at),
  )
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [success,setSuccess]=useState('')
  const [feedback,setFeedback]=useState(application.review_feedback || '')
  const [interviewReason,setInterviewReason]=useState(application.interview_reason || '')
  const [preview, setPreview] = useState<NannyDocument | null>(null)
  async function saveAgreement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy('agreement')
    setError('')
    setSuccess('')
    try {
      const res = await clientFetch(`/api/admin/applications/${application.id}/agreement`, {
        method: 'POST',
        body: new FormData(event.currentTarget),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error || 'Could not record agreement.')
        return
      }
      setSuccess(json.message || 'Signed agreement saved.');
      router.refresh()
    } catch {
      setError('Could not reach the server. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  async function patch(body: Record<string, unknown>, busyKey: string) {
    setBusy(busyKey)
    setError('')
    setSuccess('')
    try {
      const res = await clientFetch(`/api/admin/applications/${application.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminNotes: notes,
          reviewFeedback: feedback,
          interviewReason,
          ...body,
          vettingChecks: checks,
          estimatedTier: reviewedTier,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(json.error || 'Could not save this application.')
        return
      }
      setSuccess(busyKey==='checks'?'Verification checks saved.':busyKey==='publish'?'Nanny profile activated.':'Application saved.');
      router.refresh()
    } catch {
      setError('Could not reach the server. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="profile-layout">
      <div>
        {application.legacy_nanny_id&&<div className="ops-note"><p>This record belongs to an existing nanny profile. {application.legacy_completed_at?'The nanny has submitted their required details and agreement acceptance. Complete the normal verification and signed-document review.':'The nanny still needs to complete their legal details, references, documents and agreement acceptance in their portal.'}</p><p>Review and update the existing profile; no second account is needed.</p></div>}
        {success && <p role="status" className="info-note">{success}</p>}
        {error && (
          <p role="alert" className="field-error-msg" style={{ marginBottom: 16 }}>
            {error}
          </p>
        )}

        <div className="form-card">
          <h3>Identity & documents</h3>
          {documents.length === 0 && (
            <p style={{ color: 'rgba(23,50,77,0.5)' }}>
              No files were uploaded with this application.
            </p>
          )}
          <div className="vetting-docs">
            {documents.map((doc) => {
              const href = fileHref(application.id, doc.id)
              const image = isPreviewableImage(doc)
              return (
                <article className="vetting-doc" key={doc.id}>
                  {image ? (
                    <button
                      type="button"
                      className="vetting-doc-preview"
                      onClick={() => setPreview(doc)}
                    >
                      <MediaImage
                        src={href}
                        alt={documentKindLabel(doc.kind)}
                        fill
                        sizes="280px"
                      />
                    </button>
                  ) : (
                    <a
                      className="vetting-doc-preview vetting-doc-file"
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {isPdf(doc) ? 'PDF' : 'File'}
                    </a>
                  )}
                  <p className="vetting-doc-kind">{documentKindLabel(doc.kind)}</p>
                  <p className="vetting-doc-name">{doc.file_name || doc.kind}</p>
                  <div className="booking-actions" style={{ marginTop: 8 }}>
                    <a
                      className="btn-ghost"
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open
                    </a>
                    <a
                      className="btn-ghost"
                      href={fileHref(application.id, doc.id, true)}
                    >
                      Download
                    </a>
                  </div>
                </article>
              )
            })}
          </div>
          <div className="review-row" style={{ marginTop: 16 }}>
            <span className="review-key">National ID</span>
            <span className="review-val">{application.national_id_number || 'Not provided'}</span>
          </div>
          <Row label="KRA PIN" value={application.kra_pin} />
          <Row
            label="Police clearance"
            value={`${cogcLabel(application.cogc_status)}${application.cogc_date ? ` · ${application.cogc_date}` : ''}`}
          />
        </div>

        <div className="form-card">
          <h3>References</h3>
          {references.length === 0 && (
            <p style={{ color: 'rgba(23,50,77,0.5)' }}>No references were submitted.</p>
          )}
          {references.map((ref, i) => {
            const wa = waLinkTo(
              ref.phone || '',
              `Hi ${ref.full_name}, this is VacayNanny following up on a reference for ${application.full_name}.`,
              ref.country_code,
            )
            return (
              <div key={ref.id} className={i > 0 ? 'vetting-ref' : undefined}>
                <div className="review-row">
                  <span className="review-key">
                    <strong>{ref.full_name}</strong>
                  </span>
                  <span className="review-val">{ref.relationship || 'Reference'}</span>
                </div>
                <Row label="Employer" value={ref.employer} />
                <Row
                  label="Phone"
                  value={[ref.country_code, ref.phone].filter(Boolean).join(' ')}
                />
                <Row label="Email" value={ref.email} />
                <Row label="Permission to contact" value={ref.permission_to_contact} />
                <div className="booking-actions">
                  {wa && (
                    <a
                      className="btn-coral"
                      href={wa}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      WhatsApp
                    </a>
                  )}
                  {ref.email && <EnquiryReplies kind="reference" id={ref.id} subject={`VacayNanny reference: ${application.full_name}`}/>}
                </div>
              </div>
            )
          })}
        </div>

        <div className="form-card">
          <h3>Application detail</h3>
          <Row label="Full name" value={application.full_name} />
          <Row label="Date of birth" value={application.date_of_birth} />
          <Row label="Gender" value={application.gender} />
          <Row label="Email" value={application.email} />
          <Row
            label="Phone"
            value={[application.country_code, application.phone]
              .filter(Boolean)
              .join(' ')}
          />
          <Row
            label="Location"
            value={[application.town, application.county].filter(Boolean).join(', ')}
          />
          <Row label="Languages" value={joinList(application.languages)} />
          <Row
            label="Experience"
            value={
              application.experience_years
                ? `${application.experience_years} year(s)`
                : 'Not provided'
            }
          />
          <Row label="Age groups" value={joinList(application.age_groups)} />
          <Row label="Services" value={joinList(application.services)} />
          <Row label="Certifications" value={joinList(application.certifications)} />
          <Row label="Swimming" value={application.swimming} />
          <Row label="Cooking" value={application.cooking} />
          <Row label="Tutoring" value={application.tutoring} />
          <Row label="Driving" value={application.driving} />
          <Row label="Special needs" value={application.special_needs} />
          <Row label="Available days" value={joinList(application.available_days)} />
          <Row
            label="Hours"
            value={workingHoursSummary(application.working_hours_anytime, application.earliest_start, application.latest_end)}
          />
          <Row label="Travel" value={travelLabel(application.willing_to_travel)} />
          <Row
            label="Preferred locations"
            value={joinList(application.preferred_locations)}
          />
          <Row label="Pets" value={application.comfortable_pets} />
          <Row label="Multiple children" value={multipleChildrenLabel(application.comfortable_multiple)} />
          {application.bio && (
            <p
              style={{
                color: 'rgba(23,50,77,0.7)',
                lineHeight: 1.7,
                marginTop: 16,
              }}
            >
              {application.bio}
            </p>
          )}
        </div>
      </div>

      <aside>
        <AdminAgreementEvidence acceptance={acceptance} applicationId={application.id} />
        <div className="form-card">
          <h3>Decision</h3>
          <div className="review-row">
            <span className="review-key">Status</span>
            <span className="review-val">{applicationStatusLabel(application.status)}</span>
          </div>
          <Row label="Estimated tier" value={application.estimated_tier} />
          <Row label="Submitted" value={application.created_at.slice(0, 10)} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
            {APP_STATUSES.map((s) => (
              <button
                key={s}
                className="btn-ghost"
                style={{
                  padding: '8px 14px',
                  fontSize: '0.78rem',
                  opacity: application.status === s ? 1 : 0.6,
                }}
                disabled={Boolean(busy) || (s === 'approved' && !acceptance?.current)}
                onClick={() => patch({ status: s }, s)}
              >
                {({pending:'Submitted',reviewing:'Under review',changes_requested:'Request changes',approved:'Approve: pending activation',rejected:'Reject',interview:'Exceptional clarification'})[s]}
              </button>
            ))}
          </div>
        </div>

        <div className="form-card">
          <h3>Verification checklist</h3>
          <p>
            Record completed checks before approval. Uploads and self-declared experience
            do not count as verification.
          </p>
          {Object.entries({
            identity: 'ID and identity selfie verified',
            policeClearance: 'Police clearance checked',
            references: 'Both references contacted and checked',
            qualifications: 'Qualifications and tier eligibility verified',
          }).map(([key, label]) => (
            <label className="force-assign" key={key}>
              <input
                type="checkbox"
                checked={checks[key] === true}
                onChange={(e) =>
                  setChecks((value) => ({ ...value, [key]: e.target.checked }))
                }
              />
              {label}
            </label>
          ))}
          <label className="field">
            Approved tier
            <select
              value={reviewedTier}
              onChange={(e) => setReviewedTier(e.target.value as typeof reviewedTier)}
            >
              <option value="bronze">Bronze</option>
              <option value="silver">Silver</option>
              <option value="gold">Gold</option>
            </select>
          </label>
          <button
            className="btn-ghost"
            disabled={Boolean(busy)}
            onClick={() => patch({ adminNotes: notes }, 'checks')}
          >
            Save verification checks
          </button>
        </div>
        <div className="form-card">
          <h3>Signed agreement & activation</h3>
          <p className="ops-note">
            Approval emails link to online signing. A profile stays unpublished until the
            signed copy has been received and reviewed.
          </p>
          {application.agreement_reviewed_at ? (
            <>
              <p className="account-saved">
                Signed agreement reviewed on{' '}
                {formatNairobiInterview(application.agreement_reviewed_at)} EAT.
              </p>
              {isOwner && <a
                className="btn-ghost"
                href={`/api/admin/applications/${application.id}/agreement`}
              >
                Download signed agreement
              </a>}
              <button
                type="button"
                className="btn-coral"
                disabled={Boolean(busy) || application.status !== 'approved' || !acceptance?.current}
                onClick={() => patch({ publish: true }, 'publish')}
              >
                {busy === 'publish' ? 'Activating…' : 'Activate nanny profile'}
              </button>
            </>
          ) : (
            <form onSubmit={saveAgreement} className="agreement-form">
              {application.agreement_submitted_name && <p>Uploaded: {application.agreement_submitted_name}</p>}
              {!isOwner && <p>The owner reviews agreement signatures and confidential payout details after approval. You can upload the signed PDF now.</p>}
              {isOwner && application.agreement_submitted_path && <><a className="btn-ghost" href={`/api/admin/applications/${application.id}/agreement?submitted=true`} target="_blank" rel="noopener noreferrer">Open nanny-submitted signed PDF</a><label className="force-assign"><input type="checkbox" name="useSubmitted" value="true" defaultChecked />Use the nanny-submitted copy for this review</label></>}
              <label>
                Signed agreement (PDF, up to 4 MB)
                <input
                  type="file"
                  name="agreement"
                  accept="application/pdf"
                  required={!application.agreement_submitted_path}
                  disabled={application.status === 'rejected'}
                />
              </label>
              <label className="force-assign">
                <input
                  type="checkbox"
                  name="reviewed"
                  value="true"
                  disabled={!isOwner || application.status !== 'approved'}
                />
                I have reviewed the required details, approved tier, nanny signature and witness details and signature in this PDF.
              </label>
              <button
                className="btn-coral"
                type="submit"
                disabled={Boolean(busy) || application.status === 'rejected'}
              >
                {busy === 'agreement' ? 'Saving…' : 'Save signed PDF / review'}
              </button>
            </form>
          )}
        </div>
        <details className="form-card padded-disclosure" open={Boolean(application.interview_at)}>
          <summary>Exceptional interview only</summary><p>Routine interviews are not required for any tier. Record the material concern before arranging a clarification.</p><label className="field">Reason an exceptional interview is needed<textarea value={interviewReason} maxLength={2000} onChange={e=>setInterviewReason(e.target.value)}/></label>
          {application.interview_at && (
            <p className="info-note" style={{ marginBottom: 14 }}>
              Scheduled for {formatNairobiInterview(application.interview_at)} EAT
            </p>
          )}
          <div className="field">
            <label htmlFor="interview-at">Date & time (EAT)</label>
            <DatePicker
              id="interview-at"
              type="datetime-local"
              calendarLabel="interview date and time"
              value={interviewAt}
              onValueChange={setInterviewAt}
            />
          </div>
          <div className="booking-actions">
            <button
              className="btn-coral"
              disabled={busy === 'interview' || !interviewAt || interviewReason.trim().length<5}
              onClick={() =>
                patch(
                  { interviewAt, notifyInterview: true, adminNotes: notes },
                  'changes_requested',
                )
              }
            >
              {busy === 'interview' ? 'Scheduling…' : 'Schedule & email'}
            </button>
            <button
              className="btn-ghost"
              disabled={busy === 'interview-save' || !interviewAt || interviewReason.trim().length<5}
              onClick={() => patch({ interviewAt, adminNotes: notes }, 'interview-save')}
            >
              Save time only
            </button>
          </div>
        </details>

        <div className="form-card"><h3>Changes requested from the nanny</h3><p>List the exact missing, unclear or expired information. The nanny sees this feedback in their portal and notification.</p><label className="field">Required changes<textarea value={feedback} maxLength={5000} onChange={e=>setFeedback(e.target.value)}/></label></div>
        <div className="form-card">
          <h3>Internal notes</h3>
          <div className="field">
            <label htmlFor="admin-notes">
              Internal decision reason (required when rejecting; kept private)
            </label>
            <textarea
              id="admin-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              style={{ minHeight: 140 }}
            />
          </div>
          <button
            className="btn-coral"
            style={{ marginTop: 12, padding: '8px 16px', fontSize: '0.82rem' }}
            disabled={busy === 'notes'}
            onClick={() => patch({ adminNotes: notes }, 'notes')}
          >
            {busy === 'notes' ? 'Saving…' : 'Save notes'}
          </button>
        </div>

        {(application.consent_background ||
          application.consent_terms ||
          application.consent_accuracy) && (
          <div className="form-card">
            <h3>Consents</h3>
            <Row
              label="Background check"
              value={application.consent_background ? 'Yes' : 'Not provided'}
            />
            <Row label="Terms" value={application.consent_terms ? 'Yes' : 'Not provided'} />
            <Row label="Accuracy" value={application.consent_accuracy ? 'Yes' : 'Not provided'} />
          </div>
        )}
      </aside>

      {preview && (
        <div
          className="vetting-lightbox"
          onClick={() => setPreview(null)}
          role="presentation"
        >
          <MediaImage
            src={fileHref(application.id, preview.id)}
            alt={documentKindLabel(preview.kind)}
            width={1200}
            height={1600}
            style={{
              width: 'auto',
              height: 'auto',
              maxWidth: 'min(960px, 96vw)',
              maxHeight: '82vh',
              objectFit: 'contain',
            }}
            onClick={(e) => e.stopPropagation()}
          />
          <p>{documentKindLabel(preview.kind)}</p>
        </div>
      )}
    </div>
  )
}
