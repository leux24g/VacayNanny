# Paystack bank payout monitoring

The settlement worker reads the live main-merchant account every 15 minutes. It creates no charges, transfers, refunds or bank-account changes. Customer payment success and Paystack payout success remain separate records.

The owner's Payments desk shows the latest 100 payout records and the last successful check. Success means **Paystack reports the payout as successful**; the matching bank-statement credit is the final confirmation of receipt.

## Notification behaviour

- The first complete scan establishes a baseline without emailing historical payouts.
- Subsequent newly observed `success` and `failed` statuses queue an email to each active owner's verified Supabase Auth address. Pending payouts remain visible for follow-up.
- Payout updates and encrypted email jobs commit in one database transaction. Retries use a unique payout/status/owner key, and the existing delivery journal protects against repeated sends.
- The worker checks owner access and the verified address again before delivery. Ordinary administrators cannot view payout records, call settlement RPCs or receive these financial notices.
- A failed or incomplete scan retains the previous records and last-success time. Its error appears in the owner's Payments desk. Production operations health also fails after a failed scan or 45 minutes without a successful scan, using the existing external incident monitor.

The worker scans all pages, including older pending payouts, rather than relying on creation-date filters for status changes. Requests are bounded, and incomplete, inconsistent, test-mode or malformed results fail without committing a partial scan. The current scan limit is 50 pages of 100 records within the worker time budget; an oversized history raises an operational incident and requires expanding the scan strategy.

## Deployment and activation

1. Apply `supabase/migrations/20261203061006_settlement_monitoring.sql`. The change adds two private owner-readable tables and three service-only RPCs; existing payment records and booking logic are unchanged.
2. Deploy the application, including `/api/cron/settlements` and the owner email-delivery check. Keep the existing `PROD_PAYSTACK_SECRET_KEY`, `PAYSTACK_MODE=prod`, `CRON_SECRET` and notification encryption key.
3. Call the settlement route with `Authorization: Bearer <CRON_SECRET>` from a private server process. Check that the first full scan completes and `settlement_monitor.initialized` is true.
4. Apply `supabase/settlement_schedule.sql`. It reuses `vacaynanny_site_url` and `vacaynanny_cron_secret` from Supabase Vault and schedules `vacaynanny-settlement-monitor` every 15 minutes. Credentials are never embedded in the cron command. Existing booking and notification schedules remain intact.
5. Verify an actual scheduled request's HTTP response and the monitor heartbeat. Confirm the production health check remains healthy.

Test deployments skip the monitor. The worker requires the selected production environment and a live-prefixed credential; it never falls back to a test key.

## Validation

Unit tests cover live-only validation, exact amounts, discarded bank details, pagination, partial/provider failures and truthful notification wording. Isolated PostgreSQL integration tests cover owner-only access, RPC grants, concurrent leases, stale lease recovery, quiet baseline, atomic rollback, success/failure transitions, retry deduplication, failed-scan recovery and changed recipient addresses.

Provider reference: [Paystack Settlements API](https://paystack.com/docs/api/settlement/). The merchant's currently available webhook-event catalog does not provide a bank-settlement event; the worker supplies the notification through polling.
