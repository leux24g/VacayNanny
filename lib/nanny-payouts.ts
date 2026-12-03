import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
export type NannyPayout = {
 id: string; booking_id: string|null; care_enquiry_id:string|null; nanny_id:string; slot:number|null; category:string
 entry_kind:string; description:string; collection_reference:string|null; verification_note:string|null
 gross_subunit:number; commission_subunit:number|null; nanny_subunit:number|null; commission_bps:number|null; terms_version:string|null
 completion_verified_at:string; due_at:string|null; status:'pending'|'held'|'paid'|'review_required'; hold_reason:string|null
 paid_at:string|null; payment_reference:string|null
 nannies?:{display_name:string;application_id:string|null}|null
 bookings?:{total_amount_kes:number|null;destination:string}|null
}
export async function loadNannyPayouts(db:SupabaseClient,nannyId?:string):Promise<NannyPayout[]> {
 const all:NannyPayout[]=[]
 for(let offset=0;offset<100000;offset+=500) {
  let query=db.from('nanny_payouts').select('id,booking_id,care_enquiry_id,nanny_id,slot,category,entry_kind,description,collection_reference,verification_note,gross_subunit,commission_subunit,nanny_subunit,commission_bps,terms_version,completion_verified_at,due_at,status,hold_reason,paid_at,payment_reference,nannies(display_name,application_id),bookings(total_amount_kes,destination)').order('completion_verified_at',{ascending:false}).order('id').range(offset,offset+499)
  if(nannyId)query=query.eq('nanny_id',nannyId)
  const result=await query
  if(result.error)throw new Error('Nanny payout records could not be loaded.')
  all.push(...(result.data || []) as unknown as NannyPayout[])
  if((result.data?.length || 0)<500)return all
 }
 throw new Error('This report is too large. Contact support for a complete export; no partial totals are shown.')
}
export function payoutCsv(rows:NannyPayout[]) {
 const cell=(value:unknown)=>{let text=String(value ?? '');if(/^(\s*[=+\-@]|[\t\r\n])/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"'}
 const headings=['Payout ID','Booking ID','Specialist service ID','Nanny','Approved category','Entry','Description','Applicable value KES','Platform commission KES','Nanny earnings KES','Commission basis points','Terms version','Verified UTC','Deadline UTC','Status','Hold reason','Paid UTC','Payment reference','Collection reference']
 return '\uFEFF'+[headings,...rows.map(p=>[p.id,p.booking_id,p.care_enquiry_id,p.nannies?.display_name,p.category,p.entry_kind,p.description,p.gross_subunit/100,p.commission_subunit===null?'':p.commission_subunit/100,p.nanny_subunit===null?'':p.nanny_subunit/100,p.commission_bps,p.terms_version,p.completion_verified_at,p.due_at,p.status,p.hold_reason,p.paid_at,p.payment_reference,p.collection_reference])].map(row=>row.map(cell).join(',')).join('\r\n')
}
