import { NextRequest, NextResponse } from 'next/server'
import { requireOwnerProfile } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase/service'
import { loadAgreementSummary, type AgreementDetails } from '@/lib/nanny-onboarding'
import { agreementHistory } from '@/lib/agreement-history'
import { openWorkflow } from '@/lib/workflow-secrets'

export async function GET(request: NextRequest,{params}:{params:Promise<{id:string}>}) {
  if (!(await requireOwnerProfile())) return NextResponse.json({error:'Unauthorized'},{status:401})
  try {
    const {id}=await params,db=createServerClient(),acceptance=await loadAgreementSummary(db,id)
    if (!acceptance) return NextResponse.json({error:'No current acceptance is recorded.'},{status:404})
    let details: AgreementDetails | undefined
    if (request.nextUrl.searchParams.get('details') === 'full') {
      const row=acceptance.id ? await db.from('nanny_agreement_records').select('details').eq('application_id',id).eq('id',acceptance.id).single() : await db.from('nanny_agreement_acceptances').select('details').eq('application_id',id).eq('version',acceptance.version).single()
      if(row.error) throw new Error('Acceptance lookup failed')
      details=openWorkflow<AgreementDetails>(row.data.details)
    }
    return NextResponse.json({acceptance,details,history:await agreementHistory(db,id)},{headers:{'Cache-Control':'private, no-store'}})
  } catch {return NextResponse.json({error:'Acceptance details could not be loaded. Please retry.'},{status:503})}
}
