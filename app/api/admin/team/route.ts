import {NextRequest,NextResponse} from 'next/server'
import {randomBytes,createHash} from 'node:crypto'
import {requireOwnerProfile} from '@/lib/auth'
import {createServerClient} from '@/lib/supabase/service'
import {sealWorkflow} from '@/lib/workflow-secrets'
import {siteUrl} from '@/lib/constants'
import {escapeHtml} from '@/lib/application-email-templates'
import {acceptedSignupApplication} from '@/lib/nanny-onboarding'
export async function GET(){
 if(!(await requireOwnerProfile()))return NextResponse.json({error:'Owner access required.'},{status:403})
 const db=createServerClient(),[members,invitations]=await Promise.all([db.from('staff_access').select('user_id,is_owner,is_active,updated_at'),db.from('staff_invitations').select('id,email,invited_by,created_at,expires_at,accepted_at,revoked_at').order('created_at',{ascending:false}).limit(100)])
 if(members.error||invitations.error)return NextResponse.json({error:'Team access could not be loaded.'},{status:503})
 return NextResponse.json({members:members.data,invitations:invitations.data},{headers:{'Cache-Control':'private, no-store'}})
}
export async function POST(request:NextRequest){
 const owner=await requireOwnerProfile();if(!owner)return NextResponse.json({error:'Owner access required.'},{status:403})
 const body=await request.json().catch(()=>({})),email=String(body.email||'').trim().toLowerCase()
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return NextResponse.json({error:'Enter a valid email address.'},{status:400})
 const token=randomBytes(32).toString('hex'),url=siteUrl(`/admin/invitations/accept?token=${token}`)
 const notice=sealWorkflow({to:email,subject:'You have been invited to the VacayNanny team',text:`${owner.full_name} has invited you to manage VacayNanny operations. Sign in or register with ${email}, then accept this invitation within seven days:\n${url}\nFinancial access is reserved for the owner.`,html:`<p>${escapeHtml(owner.full_name)} has invited you to the VacayNanny operations team.</p><p>Sign in or register with this email, then <a href="${escapeHtml(url)}">accept your invitation</a> within seven days.</p><p>Financial access is reserved for the owner.</p>`})
 const result=await createServerClient().rpc('invite_staff',{p_actor:owner.id,p_email:email,p_hash:createHash('sha256').update(token).digest('hex'),p_notice:notice})
 return result.error?NextResponse.json({error:'Could not queue the invitation. Please retry.'},{status:503}):NextResponse.json({success:true,message:'Invitation queued for delivery.'})
}
export async function PATCH(request:NextRequest){
 const owner=await requireOwnerProfile();if(!owner)return NextResponse.json({error:'Owner access required.'},{status:403})
 const body=await request.json().catch(()=>({})),db=createServerClient(),id=String(body.id||'')
 if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:'Choose an account.'},{status:400})
 if(body.action==='revoke_invitation'){
  const result=await db.from('staff_invitations').update({revoked_at:new Date().toISOString()}).eq('id',id).is('accepted_at',null).select('id').maybeSingle()
  if(result.error||!result.data)return NextResponse.json({error:'This invitation is unavailable or already accepted.'},{status:409})
  await db.from('workflow_audit').insert({actor_id:owner.id,entity_type:'staff_invitation',entity_id:id,action:'revoked'})
  return NextResponse.json({success:true})
 }
 if(['activate','deactivate','remove'].includes(body.action)){
  const result=await db.rpc('manage_staff_access',{p_actor:owner.id,p_user:id,p_active:body.action==='activate',p_remove:body.action==='remove'})
  return result.error?NextResponse.json({error:result.error.message},{status:409}):NextResponse.json({success:true})
 }
 const role=body.role;if(!['parent','nanny','admin'].includes(role))return NextResponse.json({error:'Choose a valid role.'},{status:400})
 if(id===owner.id)return NextResponse.json({error:'The owner must retain owner access.'},{status:409})
 if(role==='nanny'){
  const identity=await db.auth.admin.getUserById(id)
  if(!identity.data.user?.email||!(await acceptedSignupApplication(db,identity.data.user.email)))return NextResponse.json({error:'A nanny must submit an application and accept the current agreement first.'},{status:409})
 }
 const membership=await db.rpc('manage_staff_access',{p_actor:owner.id,p_user:id,p_active:role==='admin',p_remove:role!=='admin'})
 if(membership.error)return NextResponse.json({error:membership.error.message},{status:409})
 if(role!=='admin'){
  const result=await db.from('profiles').update({role}).eq('id',id)
  if(result.error)return NextResponse.json({error:'Could not save the account role.'},{status:409})
 }
 return NextResponse.json({success:true})
}
