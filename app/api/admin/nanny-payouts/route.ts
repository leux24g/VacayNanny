import { NextRequest,NextResponse } from 'next/server'
import { requireOwnerProfile } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase/service'
import { loadNannyPayouts,payoutCsv } from '@/lib/nanny-payouts'
const headers={'Cache-Control':'private, no-store'}
export async function GET(request:NextRequest) {
 if(!await requireOwnerProfile())return NextResponse.json({error:'Owner access is required.'},{status:403,headers})
 try {
  const db=createServerClient(),payouts=await loadNannyPayouts(db)
  if(request.nextUrl.searchParams.get('format')==='csv')return new NextResponse(payoutCsv(payouts),{headers:{...headers,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="vacaynanny-nanny-payouts.csv"'}})
  const [nannies,care]=await Promise.all([
   db.from('nannies').select('id,display_name,application_id,tier').order('display_name'),
   db.from('contact_messages').select('id,name,care_service,care_status,quote_amount_kes,commission_bps').in('care_status',['accepted','fulfilled']).not('care_service','is',null).order('created_at',{ascending:false}),
  ])
  if(nannies.error||care.error)throw new Error('Provider/service records unavailable.')
  return NextResponse.json({payouts,nannies:nannies.data,care:care.data},{headers})
 } catch {return NextResponse.json({error:'Financial records could not be loaded completely. Refresh before relying on these totals.'},{status:503,headers})}
}
export async function POST(request:NextRequest) {
 const owner=await requireOwnerProfile()
 if(!owner)return NextResponse.json({error:'Owner access is required.'},{status:403,headers})
 try {
  const body=await request.json(),db=createServerClient()
  if(!body||typeof body!=='object')return NextResponse.json({error:'Invalid request.'},{status:400,headers})
  const uuid=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)
  let result
  if(['extra','specialist_extra'].includes(body.action)) {
   if(!uuid(body.action==='extra'?body.bookingId:body.careId)||!uuid(body.nannyId)||!uuid(body.key)||!Number.isSafeInteger(body.grossSubunit)||body.grossSubunit<=0)return NextResponse.json({error:'Choose a booking/provider and enter a valid collected amount.'},{status:400,headers})
   result=await db.rpc(body.action==='extra'?'record_paid_booking_extra':'record_paid_specialist_extra',{...(body.action==='extra'?{p_booking:body.bookingId}:{p_care:body.careId}),p_nanny:body.nannyId,p_actor:owner.id,p_key:body.key,p_gross:body.grossSubunit,p_description:body.description,p_reference:body.reference,p_note:body.note})
  } else if(body.action==='specialist') {
   if(!uuid(body.careId)||!uuid(body.nannyId))return NextResponse.json({error:'Choose an accepted service and its provider.'},{status:400,headers})
   result=await db.rpc('verify_specialist_payout',{p_care:body.careId,p_nanny:body.nannyId,p_actor:owner.id,p_reference:body.reference,p_note:body.note})
  } else {
   if(!uuid(body.id)||!['paid','hold','release','legacy_review'].includes(body.action))return NextResponse.json({error:'Choose a valid payout action.'},{status:400,headers})
   if(body.action==='legacy_review'&&(!Number.isSafeInteger(body.nannySubunit)||body.nannySubunit<0))return NextResponse.json({error:'Enter the original agreed nanny earnings.'},{status:400,headers})
   result=await db.rpc('update_nanny_payout',{p_id:body.id,p_actor:owner.id,p_action:body.action,p_reference:body.reference||null,p_paid_at:body.paidAt||null,p_note:body.note||null,p_legacy_nanny_subunit:body.nannySubunit??null})
  }
  if(result.error)return NextResponse.json({error:result.error.code==='42501'?'Owner access is required.':result.error.message},{status:409,headers})
  return NextResponse.json({success:true,id:result.data},{headers})
 } catch {return NextResponse.json({error:'Could not save this payout action. Refresh the ledger before retrying.'},{status:503,headers})}
}
