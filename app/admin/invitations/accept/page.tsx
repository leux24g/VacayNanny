import Link from 'next/link'
import PageShell from '@/components/PageShell'
import AcceptStaffInvitation from '@/components/AcceptStaffInvitation'
import {getCurrentProfile} from '@/lib/auth'
export const metadata={title:'Team invitation | VacayNanny',robots:{index:false,follow:false},referrer:'no-referrer' as const}
export default async function Invitation({searchParams}:{searchParams:Promise<{token?:string}>}){
 const {token}=await searchParams,profile=await getCurrentProfile(),valid=token&&/^[a-f0-9]{64}$/.test(token)
 const next=encodeURIComponent('/admin/invitations/accept?token='+(valid?token:''))
 return <PageShell><section className="page-hero"><h1>Join the VacayNanny team</h1></section><div className="sec-inner dash-page"><div className="form-card">{!valid?<p>This invitation link is invalid.</p>:!profile?<><p>Sign in or create an account using the invited email, then return to this link.</p><Link className="btn-coral" href={'/login?next='+next}>Sign in</Link><Link className="btn-ghost" href={'/signup?next='+next}>Create an account</Link></>:<AcceptStaffInvitation token={token}/>}</div></div></PageShell>
}
