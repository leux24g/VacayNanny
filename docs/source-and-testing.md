# Source ownership and automated testing

Verified on 3 December 2026 against GitHub repository permissions, open PR #15 and the authenticated Vercel project API.

## Where the code is

| Location | Current role |
| --- | --- |
| [vacaynanny/VacayNanny](https://github.com/vacaynanny/VacayNanny) | Organisation repository. Its older `main` branch has not incorporated the development work. The available development account has read access, without push or merge permission. |
| [leux24g/VacayNanny — feat/website-admin-paystack-refresh](https://github.com/leux24g/VacayNanny/tree/feat/website-admin-paystack-refresh) | Current development source, including the live release and subsequent fixes. Select this branch explicitly; the fork's default branch is also `main`. |
| [Organisation PR #15](https://github.com/vacaynanny/VacayNanny/pull/15) | Open, unmerged proposal from that development branch into the organisation's `main`. Later pushes update its source automatically. |
| Vercel `vacaynanny/vacay-nanny` | Hosts `https://www.vacaynanny.net`. Its Git integration still points at the organisation repository's `main`. Recent releases have been uploaded directly from committed development source using authorised project access. |
| Supabase production project | Runs the database, Auth, Storage and scheduled jobs. Database migrations are maintained under `supabase/migrations/`; dashboard activity does not synchronise GitHub source. |

At verification, the live deployment was `dpl_CajuRifdLUmJaQV3zaCAnHo8JhAN`, source commit [`464071ba9e2c8444bedaf965f39234f0758f751b`](https://github.com/leux24g/VacayNanny/commit/464071ba9e2c8444bedaf965f39234f0758f751b). Vercel's release metadata identifies `leux24g/VacayNanny` and `feat/website-admin-paystack-refresh`. The working branch contains later commits, including `0f2b208` for inline application validation. Those later changes remain pending production deployment and required Vercel email verification. A passing test or a pushed commit alone does not mean a release is live.

## Connecting testing agents now

1. Check out the development repository and branch explicitly, and record `git rev-parse HEAD` with every result. Avoid silently testing either repository's older default branch.
2. Use Node from `.nvmrc`, `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. For browser regression checks run `npx playwright install --with-deps chromium` then `npm run test:e2e`.
3. Use `npm run db:start` and `npm run test:integration` for real local PostgreSQL/Auth/Storage tests, followed by `npm run db:stop`. Docker is required. The browser fixture server binds to loopback, captures synthetic email locally and disables payment processing.
4. Use the existing [verification workflow](../.github/workflows/verify.yml). It runs on PRs and pushes to `main`, `production` and the current development branch, with read-only repository permissions and no production secrets. `workflow_dispatch` is included for manual runs once GitHub recognises the workflow on the default branch. Browser reports and screenshots are retained as run artifacts.
5. Let agents propose fixes through branches and PRs. Give testing jobs no live Paystack keys, production Supabase service key, deployment token or production customer data. A separate, authorised release step should select the tested commit, apply its reviewed migrations, verify a staged build and promote it.

The current verification workflow does not deploy, send external email, charge customers or migrate production. Keep production operations and backup workflows separate from test automation. Read-only live smoke checks can verify public navigation and `/api/health`; application submissions, OTP emails and payments belong in isolated tests unless expressly authorised.

## Recommended repository handover

An organisation maintainer should review and merge PR #15, then check that the organisation's `main` contains the intended release. Reconcile Vercel's Git integration with that up-to-date branch before enabling automatic releases. Keep required `verify` and `database` checks, review, recorded commit IDs and a distinct promotion decision. Do not redeploy the old `main` over the current site.

This document records the verified arrangement; it does not change repository ownership, permissions, branch protection or production deployment settings. See [deployment operations](deployment.md) and [portal operations](portal-operations.md) for the release and database procedures.
