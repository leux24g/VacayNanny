import { authorizedCron } from '@/lib/cron-auth'
import { createServerClient } from '@/lib/supabase/service'
import { monitorSettlements } from '@/lib/paystack-settlements'
import { withWorkerDeadline } from '@/lib/worker-context'

export const maxDuration = 60

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' }
  if (!authorizedCron(request.headers.get('authorization'), process.env.CRON_SECRET))
    return Response.json({ error: 'Unauthorized' }, { status: 401, headers })
  try {
    const result = await withWorkerDeadline(AbortSignal.timeout(45000), () =>
      monitorSettlements(createServerClient({ timeoutMs: 5000 })))
    return Response.json({ ok: true, ...result }, { headers })
  } catch {
    return Response.json({ error: 'Settlement monitoring needs review.' }, { status: 503, headers })
  }
}
export const GET = POST
