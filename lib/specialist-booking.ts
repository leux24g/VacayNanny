import 'server-only'
import {NextResponse} from 'next/server'
import {createServerClient} from '@/lib/supabase/service'
import {getCurrentProfile} from '@/lib/auth'
import {careLinkToken,sealWorkflow} from '@/lib/workflow-secrets'
import {hashGuestToken} from '@/lib/guest-access'
import {validateCareDates} from '@/lib/booking-validation'
import {validateSupport} from '@/lib/specialist-childcare'
import {limitRoute} from '@/lib/rate-limit'
import {siteUrl} from '@/lib/constants'
export async function submitSpecialistBooking(body:Record<string,unknown>,request:Request){
 const name=String(body.parentName||'').trim(),email=String(body.email||'').trim().toLowerCase(),destination=String(body.destination||'').trim(),phone=String(body.phone||'').trim()
 const dateError=validateCareDates(body.checkIn,body.checkOut),supportError=validateSupport(body.support)
 if(JSON.stringify(body).length>32000)return NextResponse.json({error:'Keep your request within the form limits.'},{status:413})
 if(dateError||supportError)return NextResponse.json({error:dateError||supportError},{status:400})
 const children=Number(body.childrenCount),nannies=Number(body.nanniesNeeded),ages=String(body.childrenAges||'').split(',').map(a=>a.trim())
 if(!name||name.length>120||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!phone||phone.length>40||!destination||destination.length>120||/[\r\n]/.test(destination)||!Number.isInteger(children)||children<1||children>20||!Number.isInteger(nannies)||nannies<1||nannies>4||ages.length!==children||ages.some(a=>!/^\d{1,2}(\.\d)?$/.test(a)||Number(a)>=18)||typeof body.requestKey!=='string'||!/^[a-f0-9-]{36}$/i.test(body.requestKey))return NextResponse.json({error:'Provide valid contact details, destination, numbers of children and nannies, and one age per child (under 18). Separate ages with commas.'},{status:400})
 const db=createServerClient(),blocked=await limitRoute(request as Parameters<typeof limitRoute>[0],db,'contact',{email});if(blocked)return blocked
 const digest=careLinkToken(email+':'+body.requestKey),hex=digest.slice(0,32),id=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-')
 const token=careLinkToken(id),trackingPath=`/care-enquiries/${id}?token=${token}`,profile=await getCurrentProfile()
 const details={destination,checkIn:body.checkIn,checkOut:body.checkOut,childrenCount:children,childrenAges:ages,nanniesNeeded:nannies,phone,support:body.support}
 const message=`Specialist childcare request\nDestination: ${destination}\nDates: ${body.checkIn} to ${body.checkOut}\nChildren: ${children}; ages: ${ages.join(', ')}\nNannies requested: ${nannies}\nPhone: ${phone}\n\n${Object.entries(body.support as Record<string,unknown>).filter(([,v])=>v!==''&&v!==false).map(([key,value])=>key.replace(/([A-Z])/g,' $1')+': '+(Array.isArray(value)?value.join(', '):String(value))).join('\n')}\n\n${String(body.notes||'').slice(0,2000)}`
 const result=await db.rpc('save_contact_enquiry',{p_row:{id,name,email,subject:'Specialist childcare assessment',message,care_service:'Specialised Childcare',childcare_details:details,service_start:body.checkIn,service_end:body.checkOut,family_id:profile?.emailConfirmed&&profile.email?.toLowerCase()===email?profile.id:null,guest_access_token_hash:hashGuestToken(token)},p_notice:sealWorkflow({to:email,subject:'Your VacayNanny specialist childcare request',text:`Hi ${name},\n\nYour specialist childcare request is received. We will assess the support needed and share a care plan and quote before confirming care.\nTrack your request: ${siteUrl(trackingPath)}\nKeep this link private.`,html:`<p>Your specialist childcare request is received. We will assess your needs and share a care plan and quote.</p><p><a href="${siteUrl(trackingPath)}">Track your private request</a></p>`})})
 if(result.error?.code==='23505')return NextResponse.json({error:'This request was already saved with different details. Review your existing request before sending another.',trackingPath},{status:409})
 return result.error?NextResponse.json({error:'Your assessment request could not be saved. Your details are preserved; please retry.'},{status:503}):NextResponse.json({success:true,trackingPath,assessmentRequired:true})
}
