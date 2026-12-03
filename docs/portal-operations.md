# Portal and agreement operations

The client portal at `/account` brings together current and historical trips, booking messages, payment status and downloadable payment records, specialist care enquiries and quote acceptance, contact details and support/security links. Payment records are an acknowledgement of verified payment, not tax invoices. Clients can access only their own private records.

The nanny portal at `/nanny` shows application progress, agreement acceptance and private documents, dated accepted-agreement copies, profile and availability, assignments and messages, completion reports, payout terms and published feedback. Unpublished applicants can follow onboarding without gaining access to family bookings. Pending applicants can add verification documents; these reset the relevant vetting check and create an administrator follow-up. Applicants with Changes requested can correct their details and references, retain existing documents and submit replacement evidence for fresh review.

The administrator portal at `/admin` separates general operations from owner-only team management, payments, quotes and payout evidence. General administrators manage applications, verification, bookings, correspondence and follow-ups. Owner-managed invitations, activation/deactivation/removal and action attribution are described in the [MVP1 acceptance matrix](mvp1-handover-review.md). Follow-ups must be reviewed and resolved by an operator; marking a payout review resolved does not send money.

## Online agreement and consent

The current document is `lib/nanny-agreement-current.json`, version `2026-12-03-consent-22-formatted`, readable in full at `/nanny-agreement` and inside the application. The optional reference PDF is `/documents/vacaynanny-nanny-agreement-2026-12-03-formatted.pdf`, SHA-256 `5bdb4b00bc7f76563904e2e469c9ba7205402d134546c8c845c8d480979bc975`. Its generation script is `scripts/generate-nanny-agreement.mts`; change the version and pinned hash together for a future revision. The original November PDF, text extraction and acceptance table remain unchanged as historical evidence.

The flow is **read agreement → complete application and payout details → tick mandatory consent → submit**. Names and identity/contact information are reused from the application. There are no separate nanny or witness signatures. Application and acceptance commit together; unchecked or stale consent fails both server and database validation. New records contain server acceptance time, exact version/document fingerprint, account identity where available and encrypted payout details. Repeated submissions reuse the original acceptance and time. Changed details create another dated record without replacing the previous one.

An accepted PDF contains the exact versioned agreement and completed acceptance evidence. It is generated immediately after submission, with an atomic durable `agreement_pdf` job for recovery. Private Storage paths are unique to the acceptance and content hash. Recorded documents and acceptance evidence cannot be overwritten. Downloads verify the stored PDF fingerprint. Owners can view/download current and historical copies from each application; nannies can download their own copies through authenticated endpoints. General operations staff can review identity documents but cannot read or modify confidential agreement PDFs or payout accounts. Bank/M-Pesa details remain encrypted in the private record, masked by default and revealed only by the owner endpoint.

Choosing Nanny on signup opens the application and reuses any entered name/email. After submission, account setup reuses those details and verifies email. All application sections, visited steps and agreement details save on the same device; selected files use IndexedDB. Signed-in drafts are scoped to their application. Storage failures are visible, passwords/codes are never saved, and submission clears sensitive drafts. Introducing a new version resets only consent, retaining entered details. Existing applicants can still link their accounts using archived acceptance, then review the new agreement without starting over.

Approval requires identity, police clearance, reference and qualification checks; routine interviews are not required. Publication requires approval, current consent and its generated copy, then an explicit activation action. Agreement acceptance alone does not publish a profile.

## Application validation and identity

The four application steps use the same field-and-step validation rules as the upload-preparation and submission APIs. Attempting Continue validates that step; submitting validates the complete application. Every affected control or selection group shows its own message and error styling. The summary links directly to each issue, marks affected steps and moves focus/scrolling to the first relevant control, including earlier steps. Corrected fields clear their own issues immediately, while unrelated errors remain visible. Server field errors use the same contract; technical submission failures preserve answers and selected documents.

Acceptance uses the full name already captured in Personal Information. There is no separate typed-signature name requirement or field. Old signature/witness draft properties are ignored, and the submission payload contains only the current consent and payout fields. The backend derives accepted identity from the application and stores authoritative acceptance time and agreement version. Draft sections and files survive navigation, reloads and failed requests; successful submission clears sensitive draft fields and files while retaining the name/email for account verification.

## Nanny payout ledger

New bookings and new specialist quotes snapshot `2026-12-03-flat-22`: **22% platform commission and 78% nanny allocation**, across Bronze, Silver and Gold. The calculation covers the entire applicable value: base care, additional hours/days, overnight care, specialist supplements and agreed paid add-ons. There is no separate KES 60 fee or provider-fee deduction from the nanny's allocation. Shared bookings distribute the gross and total commission by assignment slot, reconciling every cent.

Nannies submit their completion report before requesting the family's confirmation code. A verified completion creates one immutable payout record per assignment and sets its deadline to verification time plus **24 elapsed hours**, including weekends. Repeated confirmation does not create duplicate earnings or reset the deadline. Minute-level automation queues owner-only verified, due-soon and overdue notices. A documented hold preserves the original deadline.

In **Admin → Payments → Nanny earnings & payouts**, the owner can review values, approved categories, commission, earnings, outstanding/held/overdue payouts and completed payments, and export the complete CSV. Record actual bank/M-Pesa transfer reference and EAT payment date only after payment is confirmed. This action records an external transfer; the platform does not initiate automatic bank/M-Pesa transfers. Completion verification and a customer payment do not themselves mark a nanny as paid.

For agreed, collected extra work, select its verified booking or specialist service and provider, record amount, collection reference and completion evidence. This creates another allocation/deadline without rewriting the original quote or charge. Commission rounding reconciles against cumulative service value. Standalone specialist care requires the owner to confirm the approved provider, collected accepted quote and client completion evidence before generating its payout.

Historical bookings retain their original terms. Previously verified work is listed as **review required**, with no invented 22% split or new deadline. The owner records the original agreed earnings and supporting evidence before recording payment. Existing accepted agreements and payment records are preserved. Nanny portals show individual ledger earnings and actual payment references rather than presenting family totals as nanny balances.

## Queue operation

Authoritative account and booking changes commit immediately through protected APIs. Notifications and file cleanup use the durable database outbox. Application saves, decisions, document submissions, completion confirmation and their follow-up work commit together in database transactions. Browser requests receive meaningful errors and retain unsaved form values on recoverable failures.

Minute-level Supabase Cron and the daily Vercel fallback call the protected worker. It claims one job when it is ready to start, uses a bounded invocation budget and per-job/provider deadlines, and records worker runs. A three-minute expired lease becomes eligible for recovery. Transient failures back off, up to eight attempts including interrupted workers, then become failed jobs with an operations follow-up. Jobs are not retried indefinitely.

The email delivery journal records delivery start and provider acceptance. Accepted emails resume bookkeeping without another send. An interrupted SMTP send with an unknown result requires an operator to inspect provider logs and confirm non-delivery before resend. SMTP Message-ID alone cannot guarantee deduplication. Resend retries use a stable idempotency key and stop for review once the safe retry window expires. OTPs are delivered immediately with request deadlines because authentication needs the result in the current request.

Private upload cleanup runs after three hours and checks application/document references before deletion. Public photo cleanup checks all catalog/profile references and retains files still in use. The administrator Follow-ups panel shows summary cards, status filters, due dates and named assignees. It loads all unresolved work separately from the latest 200 resolved items; older open tasks cannot be hidden by recent resolutions. A delivery-health disclosure exposes queue counts, expired leases, failed jobs and recent worker status. A failed job needs attention; it is not described as successful processing.

## Existing accounts and independent recovery

Existing nanny onboarding, the nine owner-confirmed destinations, bounded browser requests, readiness checks, external alerts and encrypted complete backups are described in [operations and recovery](operations-recovery.md). Existing nannies complete the full linked application through their current account; their coverage and agreement acceptance are not filled in for them.

## Release checks

Earlier coordinated schema additions are `20261124163614_nanny_agreement_acceptance.sql`, `20261124164634_bounded_queue_workers.sql` and `20261124165435_care_completion_reports.sql`. Apply them after the existing payment/workflow/auth release. Do not replay the earlier production bundles.

Regression coverage includes agreement-gated account creation, immutable private acceptance evidence, document review, ownership checks, report/code invalidation, retry exhaustion, lease recovery, uncertain SMTP delivery and referenced-photo retention. Public imagery is still, with an error fallback and no Pause control. Browser checks include the public site and all three portals at phone, tablet and desktop widths. Live smoke checks do not send customer test emails or charge live cards.

## MVP1 workflow and permissions release

Apply `20261129215558_mvp1_workflows_and_permissions_1.sql`, `20261129215559_mvp1_workflows_and_permissions_2.sql`, `20261129220403_mvp1_child_age_details.sql` and `20261129223833_mvp1_correspondence_retention.sql` after the previous operations release. The enum/schema phase commits before the function phase. Bootstrap the explicitly selected verified owner through the service-only owner RPC; never infer ownership from editable user metadata. General admins cannot remove the owner or gain financial access.

Routine interviews are removed for every tier. Approval records document/reference checks and leaves the nanny pending activation. A completed signed PDF may be staged before approval; the owner reviews its payout/signature content after approval. All other activation gates remain. Saved exceptional interviews require a material reason.

Official replies to enquiries and references commit correspondence and a sealed email job atomically. Staff names, source context, queue state and provider acceptance remain traceable. Completed notification jobs can expire after 30 days without deleting correspondence or blocking scheduled automation. Queued delivery is not described as inbox delivery. The official sender and Reply-To are `vacaynannybookings@gmail.com`.

The owner removed the separate hosted UAT requirement. `npm test`, `npm run test:integration` and `npm run test:e2e` use isolated synthetic data and local mail; no dummy records are placed in production.

## Consolidated December release

Apply `20261203074742_consent_agreements_and_nanny_payouts.sql` after `20261203071346_working_hours_anytime.sql`, together with this application release. The migration is prepared and tested locally; check the release record before assuming it is deployed. It introduces immutable checkbox acceptance records, private payout records, verified-completion triggers, elapsed-hour deadlines, owner-only financial actions and stricter agreement Storage policies. All new privileged RPCs are service-only and security invoker. Fresh-database tests, real application-route submission, private file access, multi-nanny/add-on rounding, historical preservation, payout recording and responsive browser flows cover this release.

## Agreement visual format

The current online agreement and generated copies follow the supplied professionally formatted design: DejaVu Sans, the orange sun mark, navy `#193653` section headings, coral `#e86f4e` and green `#39765d` callouts, soft tinted panels, white paper, a navy commission-table header and restrained document header/footer rules. Reference source SHA-256: `414b8ebc50edfb0a4662cca76d57bfaf6837c0e3de0da80ca004658f084a3b67`. PDF pages use US Letter (612 × 792 pt); the website reflows for small screens and keeps the same palette. The accepted-copy evidence page uses the same branding.

This is a visual revision: the existing clauses, mandatory consent and 22%/78%/24-hour commercial model remain intact. `lib/agreement-templates.ts` retains the prior template and fingerprint so pending jobs and already accepted versions remain readable and unchanged. Apply `20261203082838_agreement_brand_format.sql` after the consolidated consent/payout migration. This changes the version used for new acceptance without rewriting any stored acceptance or financial record. Acceptance of the previous identical 22%/78% terms remains valid for eligibility and payment, so this cosmetic refresh does not force existing applicants to re-accept or re-enter payout details.
