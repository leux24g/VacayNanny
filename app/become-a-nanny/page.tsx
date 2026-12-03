import NannyApplicationForm from '@/components/NannyApplicationForm'
import { getCurrentProfile } from '@/lib/auth'

export default async function BecomeANanny() {
  const profile = await getCurrentProfile()
  const names = profile?.full_name?.trim().split(/\s+/) || []
  return <NannyApplicationForm accountId={profile?.id} initialContact={profile ? {
    firstName: names[0] || '', lastName: names.slice(1).join(' '),
    email: profile.email || '', phone: profile.phone || '',
  } : undefined} />
}
