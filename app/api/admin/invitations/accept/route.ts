import {NextRequest,NextResponse} from 'next/server'
import {createHash} from 'node:crypto'
import {getCurrentProfile} from '@/lib/auth'
import {createServerClient} from '@/lib/supabase/service'
export async function POST(request:NextRequest){
 const profile=await getCurrentProfile();if(!profile?.emailConfirmed)return NextResponse.json({error:'Sign in with the invited email and verify it first.'},{status:401})
 const body=await request.json().catch(()=>({}));if(typeof body.token!=='string'||!/^[a-f0-9]{64}$/.test(body.token))return NextResponse.json({error:'Invalid invitation.'},{status:400})
 const result=await createServerClient().rpc('accept_staff_invitation',{p_actor:profile.id,p_verified_email:profile.email,p_hash:createHash('sha256').update(body.token).digest('hex')})
 return result.error?NextResponse.json({error:result.error.message},{status:409}):NextResponse.json({success:true})
}
