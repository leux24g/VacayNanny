# Production payments verification | 30 November 2026

Online collection is already configured for production at `https://www.vacaynanny.net`. This review required no mode switch, credential replacement, schema change or application redeployment. The active Vercel deployment is `dpl_F4kj16cp1AgxP5epdb25eUryvNQf`, application commit `34705f04eb6d5f7ce92b3b76644fca2add67ff0c`.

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

- No real card/M-Pesa charge, successful paid booking or merchant settlement was created or asserted by this review. Confirm these with an owner-controlled real payment through the normal booking flow. A provider ping does not prove collection, refunds, international-card acceptance or settlement.
- The previous real Paystack sandbox checks covered M-Pesa and successful/declined cards against isolated application data. Sandbox success does not replace live merchant acceptance.
- Refund and nanny payout execution remain manual. Enabling collection does not enable automatic payouts.
- A separate hosted UAT environment is still outstanding. Production deliberately rejects test-mode webhooks; do not use test credentials to mark production bookings paid.
- The handover's owner-only financial permission requirement remains outstanding. General administrators currently share administrator financial access; see the [handover review](mvp1-handover-review.md).

Private verification evidence is under ignored `artifacts/payments-production-review/`; it records successful checks without credential values. The script used only configuration reads, harmless signed pings and invalid-input checks. It created no production booking, test applicant, payment attempt or customer message.

Provider references: [Paystack test/live payment checklist](https://paystack.com/docs/payments/test-payments/), [webhook endpoints and signed pings](https://paystack.com/docs/api/webhook-endpoints/), [test and live API keys](https://paystack.com/docs/api/authentication/).
