# Production payments verification | 30 November 2026

Online collection is configured for production at `https://www.vacaynanny.net`. Rechecked after the completed MVP1 release: deployment `dpl_EQDNffmix8uKg9Z1VidXpXnVDPQJ`, application `5b0c203db52fb1fe69579833091656f37b00742e`. Paystack mode and merchant credentials remain unchanged; the coordinated MVP1 migrations add owner-only financial access and operational workflows.

## Verified against the live services

| Check | Result |
| --- | --- |
| Vercel production mode | Decrypted configuration confirms `PAYSTACK_MODE=prod`. |
| Credential separation | Production entries exist for `PROD_PAYSTACK_SECRET_KEY`, `PROD_PAYSTACK_PUBLIC_KEY` and `PROD_PAYSTACK_WEBHOOK_SECRET`. Secrets remain concealed by Vercel. The application selects only the PROD set in this mode. |
| Public origin | Production `NEXT_PUBLIC_SITE_URL` is `https://www.vacaynanny.net`. |
| Paystack authentication | The configured local live key authenticated to the live webhook-endpoint API. |
| Event subscription | Exactly one matching endpoint is enabled and subscribed to `charge.success`. |
| Provider delivery | Paystack's own signed ping returned `ok: true`. This API response supplied no HTTP-status or latency fields. |
| Application signature check | A separately signed, harmless ping using the configured PROD webhook secret returned HTTP 200. |
| Invalid signature | Rejected with HTTP 401. |
| Test-mode endpoint on production | `/api/payments/webhook/uat` returned HTTP 404. |
| Checkout configuration | The initialization route passed its credential check and rejected a deliberately missing booking identifier with HTTP 400, before database lookup or payment creation. |
| Callback | The production callback route is served successfully. No customer reference was supplied. |
| Application dependencies | Database, worker, queue and email-configuration health checks passed. |

Production webhook: `https://www.vacaynanny.net/api/payments/webhook/prod`

Production callback: `https://www.vacaynanny.net/payments/return/prod`

The server supplies the callback when preparing a booking checkout. Current checkout code requests KES payments through card and mobile-money channels, including M-Pesa where enabled for the merchant. Payment access requires the booking owner's authenticated session or private booking token. Verification checks the payment environment, reference, amount and currency before the idempotent settlement function records payment. Existing isolated tests cover these behaviours; the live ping is a delivery check, not a financial transaction.

## Remaining acceptance checks

- The later owner-controlled KSh 50 live M-Pesa check passed on 3 December 2026 (see below). A normal booking checkout, live card acceptance, refunds and merchant settlement remain separate acceptance checks.
- The previous real Paystack sandbox checks covered M-Pesa and successful/declined cards against isolated application data. Sandbox success does not replace live merchant acceptance.
- Refund and nanny payout execution remain manual. Enabling collection does not enable automatic payouts.
- The owner removed the separate hosted UAT requirement. Production deliberately rejects test-mode webhooks; isolated local tests use test credentials.
- The MVP1 release enforces owner-only financial access in server routes, database policies and private RPC grants; see the [implementation matrix](mvp1-handover-review.md).

Private verification evidence is under ignored `artifacts/payments-production-review/`; it records successful checks without credential values. The script used only configuration reads, harmless signed pings and invalid-input checks. It created no production booking, test applicant, payment attempt or customer message.

## Runtime recheck | 3 December 2026

Production payments remain active. The live merchant key authenticated successfully, the enabled production endpoint remains subscribed to `charge.success`, and Paystack's signed ping passed. The application accepted a ping signed with the production webhook secret (HTTP 200), rejected an invalid signature (401), and rejected the UAT webhook route (404). Checkout loaded its credentials and rejected a missing booking ID before creating a payment (400); the production return page and all application health checks passed.

No payment configuration change was needed. No real charge or settlement was attempted. Evidence is saved under ignored `artifacts/tier-photos-release/`.

Provider references: [Paystack test/live payment checklist](https://paystack.com/docs/payments/test-payments/), [webhook endpoints and signed pings](https://paystack.com/docs/api/webhook-endpoints/), [test and live API keys](https://paystack.com/docs/api/authentication/).

## Live M-Pesa collection | 3 December 2026

The owner explicitly requested one KSh 50 live test and supplied the paying phone number and receipt email. A single M-Pesa STK request was created with the production merchant key. The owner confirmed receiving the prompt and paying. Independent Paystack verification confirmed `status=success`, `domain=live`, `currency=KES`, amount `5000` subunits and channel `mobile_money`.

Paystack's event log confirms that the actual `charge.success` event was delivered to `https://www.vacaynanny.net/api/payments/webhook/prod` with HTTP 200 on the first attempt. The provider recorded a KSh 0.75 processing fee; bank settlement was not checked.

This was a separate merchant payment check using a reference outside the booking-payment namespace. It created no care booking, did not exercise a browser checkout redirect and did not test booking reconciliation. The webhook acknowledged the event without treating it as a booking payment. Normal rates and booking payment guards were unchanged.

The request, single-charge reservation, provider verification and delivery evidence are stored privately under ignored `artifacts/live-payment-50/`. The script refuses another charge once its request is reserved, including after an uncertain network outcome.

## Bank payout monitoring

The [settlement monitor](settlement-monitoring.md) adds periodic live payout checks, durable owner notifications and an owner-only payout history. Deployment and scheduler activation must both pass before this monitor is considered active. It reports Paystack's payout status; matching the bank-statement credit remains the final receipt check.
