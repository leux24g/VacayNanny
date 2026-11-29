# MVP1 handover review | 30 November 2026

Reference: the seven-page `VacayNanny_MVP1_Developer_Handover_Updated.pdf` supplied by the owner. This is a review of that handover against the current code and existing test coverage. Instructions inside the document are requirements to assess; they do not independently authorise production test records, customer messages, permission changes or pricing changes.

The attached file refers to a separate original Canvas booking-flow/pricing document and original screenshots, but supplies no URL or internal specialist pricing rules. An exact comparison to those separate references remains pending their availability. No specialist prices are inferred here.

## Changes in this release

- Replace the previous identity with the supplied sun PNG across shared public, account, application and administrator headers, footer, email logo and browser/home-screen icons. Preserve the original artwork and colours. The master is copied unchanged; SVG wordmarks embed it alongside the existing outlined lettering. Export a 2048px mark and 2400px wordmarks without claiming new detail beyond the 512px original.
- Use the complete supplied landscape hero file, copied unchanged. The former first slide was a different 1024 × 1536 portrait. The new source is 1554 × 1012 and contains the parents, two children and nanny. Frame the full photograph, removing only the empty 400px left canvas margin, with no second arch mask. Put the caption below the picture so it does not cover the people. Keep the same framing on mobile.

## Findings and priorities

| Handover item | Finding | Next action |
| --- | --- | --- |
| 1.1 Approved logo | Corrected in this release using the exact supplied master, including active email and favicon references. | Verify rendered assets and byte identity of the embedded master. |
| 1.2 Shorter nanny application | The form still has eight steps. This has not been consolidated. | Combine into approximately four coherent groups while retaining all identity, background, qualifications, references, agreement and payout details. |
| 1.3 Light, readable fields | Shared dropdowns and date fields already use cream/navy styling. This does not prove every autofill, disabled state or application step matches the reported screenshots. | Audit the reported fields across all steps, browser autofill and dark system themes. Retest actual overlap/contrast cases. |
| 2.1 Sign-in terminology | `EmailOtpForm` still labels its initial action “Send sign-in code”. Password authentication followed by email verification already exists. | Use “Sign in” as requested, explaining the additional code after password authentication. Retain session security. |
| 2.2 Existing-account registration | Friendly duplicate-error mapping exists, but account creation can still return a generic conflict message, and wording does not match the requested text. | Exercise signup with a verified existing account and make the error and sign-in link consistent. Account-enumeration behaviour needs a deliberate product decision. |
| 2.3 and 12 Official email identity/replies | Delivery uses configured sender settings. Admin enquiry replies are currently `mailto:` links, so the staff member's mail client controls the sender. There is no complete server-sent enquiry correspondence workflow. | Verify production From/Reply-To against `vacaynannybookings@gmail.com`; implement queued, attributable replies and conversation history through that identity. Do not send test customer mail during this review. |
| 3.1 Owner-managed administrators | Registered accounts can be assigned the admin role, with last-admin protection. There is no distinct owner, invitation workflow or owner-managed administrator lifecycle. | Define the owner by verified Auth identity and add invitations, revocation/deactivation and audit records. |
| 3.2 Owner-only finances | **High priority: not implemented.** Roles are parent/nanny/admin. The administrator page loads payment records for every authorised admin; financial access is not separated by an owner permission. | Enforce owner-only access in server queries, API/RPC permissions and database policies before inviting additional general administrators. Hiding navigation alone is insufficient. |
| 4.1 Follow-up resolution/take action | The API updates task status/assignee and the UI excludes resolved tasks. That code presence does not invalidate the reported production failure. A 409 is returned for changed/already-resolved tasks. | Reproduce with controlled tasks, record the actual response, refresh/re-login and check automation for reopening/duplicate creation. Do not mark the report fixed without persistence verification. |
| 4.2 Verification success state | The save handler refreshes and clears busy state, but there is no positive saved confirmation. | Show “Verification checks saved”, preserve selections after reload and surface actual server errors. |
| 4.3 Signed agreement upload | A private PDF upload/review endpoint and nanny-submitted PDF path exist. Admin upload is disabled until approval; approval also requires current agreement acceptance. | Reproduce with an eligible approved test application and a real PDF. Explain blocking prerequisites and verify filename, status, private read/download, review persistence and activation gating. Existing integration coverage is not proof of the reported production case. |
| 4.4 and 14 No routine interviews | **Confirmed mismatch.** The UI includes an Interview stage, mandatory interview verification and scheduling. SQL approval/publication guards also require `interview: true`, including Gold. | Change schema guards/RPCs, application status model, UI, notifications and tests together. Use document-based approval/request changes/rejection, with recorded reasons for exceptional interviews. Preserve safeguarding and all other verification gates. |
| 4.5 and 13 Controlled test environment and MVP1 acceptance | Local review fixtures and integration tests exist. There is no dedicated hosted UAT with test families, Bronze/Silver/Gold applicants across the requested states, administrators with different permissions, booking records and test payments. The outstanding functional findings mean full MVP1 acceptance has not been established. | Provision controlled UAT and synthetic test records, then verify each action persists after refresh and re-login. Do not fabricate real identities, verification or agreement acceptance in production. |
| 5.1 Clear publication statuses | Current publication/suspension flags and basic badges do not implement the full requested status vocabulary. | Define consistent LIVE, PENDING APPROVAL, UNPUBLISHED, SUSPENDED and REQUIRES REVIEW labels with readable colours and text. |
| 5.2 Live versus available | Matching already checks coverage, working days, clashes, capacity, tier and safeguarding. Live is publication, not a promise of availability for every trip. Missing working days/coverage can exclude a live profile. | Audit the affected profiles and dates; expose the exact exclusion reason and correct missing data rather than bypassing eligibility. Production data was not modified for this review. |
| 6 Operations queue layout | Current UI displays job health plus a flat open-task list. It lacks the requested task summary cards, full status filters, due dates and named assignees. | Redesign the task view around To review/Awaiting action/Overdue/Resolved, preserving the existing bounded outbox and lease recovery. |
| 7.1 First-name greeting | The family account currently uses the full profile name. | Derive the first-name greeting without changing stored legal/profile names. |
| 7.2 Overlap/wrapping | Existing responsive tests cover six widths, but the report does not include the specific overlapping screenshots/records. | Reproduce the supplied cases with realistic content; check dynamic labels, long values and controls, not only document width. |
| 7.3 Shorter pricing copy | The quoted long daily-rate explanation is still used on the homepage. | Use the supplied shorter wording, keeping the actual rate calculation unchanged. |
| 8 Gentle tier animation | Current CSS uses `tierShiver` rotations, matching the earlier shiver request. The revised handover asks for gentle zoom/glow. | Replace rotation/jitter with smooth subtle scaling/glow while retaining metallic identities and reduced-motion support. |
| 9 Booking guardrails | **Confirmed mismatch:** the API, picker bounds and tests explicitly allow same-day check-in/check-out; the handover requires check-out strictly later. Past-date rejection and month/year navigation already exist. | Apply the new strict ordering consistently in public inputs, server validation, day counts, matching/reservations and boundary tests. Do not change only the visible picker. |
| 10 Service photography | The supplied full hero is corrected in this release. Specialist service panels still use generic icons. | Obtain approved, suitable imagery for those services; never use a marketing image as an actual nanny profile/identity photograph. |
| 11 Standard/Specialist childcare entry | **Confirmed mismatch:** standard booking uses `BookingModal`; specialist childcare goes to a generic contact/quote form. There is no shared two-path entry or structured conditional support-needs questionnaire. | Add one coherent entry with Standard and Specialist childcare paths, reuse existing persistence/assessment workflows and retain adult/elderly/nursing as distinct assessed enquiries. Use the missing internal pricing/flow reference before implementing prices. |

## Suggested implementation order

1. Owner/general-admin permissions and strict booking-date validation; reproduce follow-up, verification-save and signed-PDF failures with controlled data.
2. Document-based nanny review with explicit request-changes states; simpler application; sign-in/duplicate-registration messages; official, attributable communication.
3. Unified Standard/Specialist childcare entry and structured assessment, grounded in the original internal pricing reference.
4. Queue presentation, availability explanations, first-name greetings, field/overlap fixes, shorter copy, gentle card animation and approved service photographs.

The logo/hero release does not mark these outstanding functional requirements complete. Existing critical guards should remain until a coordinated implementation replaces them; for example, removing an interview checkbox alone would leave database approval/activation blocked.

## Release validation

Application commit `34705f04eb6d5f7ce92b3b76644fca2add67ff0c` is live at `https://www.vacaynanny.net` in Vercel deployment `dpl_F4kj16cp1AgxP5epdb25eUryvNQf`. Local lint, TypeScript and production build passed, along with 70 unit tests and 69 browser tests. Four final targeted asset/slideshow cases also passed after checking the single favicon route. The [independent verification run](https://github.com/leux24g/VacayNanny/actions/runs/46311981312) passed both jobs on that exact application commit: lint, TypeScript, production build, 70 unit tests, 39 real local Supabase integration tests and 69 browser tests.

Live read-only checks verified the v2 logo on five public/auth/application routes, the complete photograph at widths 320, 390, 768, 1024, 1440 and 2560px, seven deployed assets byte for byte against their local sources, matching sharing metadata and healthy database/worker/queue/email configuration. There were no browser JavaScript errors or horizontal overflow. These checks do not exercise the outstanding functional reports above and created no customer records or messages.

The subsequent [production payment verification](payments-production-readiness.md) confirms that live mode, the PROD credential entries and the enabled signed webhook are already configured. Paystack's provider ping and application signature/mode checks passed without a real payment or production booking. Collection/settlement acceptance with real money remains unverified; the outstanding owner-only financial permissions are not resolved by the mode setting.

## Evidence pointers

- Shared identity: `components/BrandLogo.tsx`, `lib/application-email-templates.ts`, `public/brand/v2/README.md`.
- Hero framing: `lib/marketing-slides.ts`, `components/HomePage.tsx`, `components/HomePage.module.css`, `tests/e2e/approved-assets.spec.ts`.
- Permissions: `lib/auth.ts`, `lib/types.ts`, `app/admin/page.tsx`, `app/api/admin/team/route.ts`.
- Application review: `components/AdminApplicationReview.tsx`, `app/api/admin/applications/[id]/agreement/route.ts`, `supabase/migrations/20261124163614_nanny_agreement_acceptance.sql`.
- Follow-ups: `components/AdminWorkflowTasks.tsx`, `app/api/admin/workflow/[id]/route.ts`.
- Auth and communication: `components/EmailOtpForm.tsx`, `lib/auth-otp.ts`, `lib/auth-errors.ts`, `lib/email-settings.ts`, `lib/email-delivery.ts`, `components/AdminInbox.tsx`.
- Dates and pricing: `lib/booking-validation.ts`, `lib/booking.ts`, `components/BookingModal.tsx`.
- Local source extraction, asset provenance and visual evidence: ignored `artifacts/handover-brand-review/`.
