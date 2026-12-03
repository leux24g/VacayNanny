import {NextRequest,NextResponse} from 'next/server'
import {getCurrentProfile} from '@/lib/auth'
import {createServerClient} from '@/lib/supabase/service'
import {DAYS_OF_WEEK} from '@/lib/constants'
import {validIsoDate,todayInNairobi} from '@/lib/booking-validation'
import {ownNannyApplication} from '@/lib/nanny-onboarding'
import {workingHoursError,workingHoursRecord} from '@/lib/working-hours'
export async function GET(){
 const profile=await getCurrentProfile();if(!profile)return NextResponse.json({error:'Sign in first.'},{status:401})
 const db=createServerClient(),app=await ownNannyApplication(db,profile);if(!app)return NextResponse.json({error:'Application not found.'},{status:404})
 const refs=await db.from('nanny_references').select('*').eq('application_id',app.id).order('sort_order')
 if(refs.error)return NextResponse.json({error:'Your references could not be loaded.'},{status:503})
 const fields=['id','status','review_feedback','full_name','date_of_birth','phone','country_code','gender','languages','county','town','national_id_number','kra_pin','cogc_status','cogc_date','experience_years','age_groups','services','bio','certifications','swimming','cooking','tutoring','driving','special_needs','available_days','earliest_start','latest_end','working_hours_anytime','willing_to_travel','preferred_locations','comfortable_pets','comfortable_multiple']
 return NextResponse.json({application:Object.fromEntries(fields.map(k=>[k,(app as unknown as Record<string,unknown>)[k]])),references:refs.data},{headers:{'Cache-Control':'private, no-store'}})
}
export async function PATCH(request:NextRequest){
 const profile=await getCurrentProfile();if(!profile)return NextResponse.json({error:'Sign in first.'},{status:401})
 const db=createServerClient(),app=await ownNannyApplication(db,profile);if(!app)return NextResponse.json({error:'Application not found.'},{status:404})
 const body=await request.json().catch(()=>null)
 if(!body?.changes||typeof body.changes!=='object'||Array.isArray(body.changes)||!Array.isArray(body.references)||body.references.length!==2||JSON.stringify(body).length>50000)return NextResponse.json({error:'Provide complete application updates and two references.'},{status:400})
 if(Object.values(body.changes).some(v=>typeof v==='string'&&v.length>5000))return NextResponse.json({error:'Keep each answer within 5,000 characters.'},{status:400})
 const days=body.changes.available_days
 if(days!==undefined&&(!Array.isArray(days)||!days.length||days.some((day:unknown)=>!(DAYS_OF_WEEK as readonly unknown[]).includes(day))))return NextResponse.json({error:'Choose valid full weekday names for availability.'},{status:400})
 if(body.changes.cogc_date&&(!validIsoDate(body.changes.cogc_date)||body.changes.cogc_date>todayInNairobi()))return NextResponse.json({error:'Choose a valid police clearance date, today or earlier.'},{status:400})
 const anytime=body.changes.working_hours_anytime===undefined?app.working_hours_anytime??false:body.changes.working_hours_anytime
 const earliest=body.changes.earliest_start===undefined?app.earliest_start:body.changes.earliest_start
 const latest=body.changes.latest_end===undefined?app.latest_end:body.changes.latest_end
 const hoursError=workingHoursError(anytime,earliest,latest)
 if(hoursError)return NextResponse.json({error:hoursError},{status:400})
 const changes={...body.changes,...workingHoursRecord(anytime,earliest,latest)}
 const r=await db.rpc('save_application_corrections',{p_id:app.id,p_actor:profile.id,p_changes:changes,p_references:body.references})
 return r.error?NextResponse.json({error:r.error.message},{status:409}):NextResponse.json({success:true})
}
