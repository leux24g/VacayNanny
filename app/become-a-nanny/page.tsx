import NannyApplicationForm from '@/components/NannyApplicationForm'
import { getCurrentProfile } from '@/lib/auth'
import {redirect} from 'next/navigation'
import {createServerClient} from '@/lib/supabase/service'
import {ownNannyApplication} from '@/lib/nanny-onboarding'
import NannyApplicationEntry from '@/components/NannyApplicationEntry'
import PageShell from '@/components/PageShell'
import PortalLoadError from '@/components/PortalLoadError'

export default async function BecomeANanny() {
  const profile = await getCurrentProfile()
  if(profile){
    let target:string|null=null
    try{
      const app=await ownNannyApplication(createServerClient(),profile)
      if(app)target=app.legacy_nanny_id&&!app.legacy_completed_at&&app.status!=='rejected'?'/nanny/onboarding':'/nanny#nanny-onboarding'
    }catch{return <PageShell><div className="sec-inner dash-page"><PortalLoadError message="Your existing application could not be checked. Refresh to resume it safely."/></div></PageShell>}
    if(target)redirect(target)
  }
  const names = profile?.full_name?.trim().split(/\s+/) || []
  if(!profile)return <NannyApplicationForm/>
  return <NannyApplicationEntry key={profile.id} accountId={profile.id} initialContact={{
    firstName: names[0] || '', lastName: names.slice(1).join(' '),
    email: profile.email || '', phone: profile.phone || '',
  }} />
}
