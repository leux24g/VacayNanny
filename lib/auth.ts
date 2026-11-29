import { createSupabaseServer } from '@/lib/supabase/server'
import { hasSupabaseConfig } from '@/lib/supabase'
import { withTimeout } from '@/lib/withTimeout'
import type { Profile, UserRole } from '@/lib/types'
import { redirect } from 'next/navigation'

const AUTH_MS = 4000

export type CurrentProfile = Profile & { emailConfirmed: boolean }

export { emailOwnershipProven, profileOwnsBooking } from '@/lib/booking-ownership'
import { emailOwnershipProven, type AuthIdentity } from '@/lib/booking-ownership'

export async function getSessionUser() {
  if (!hasSupabaseConfig()) return null
  return withTimeout(
    (async () => {
      try {
        const supabase = await createSupabaseServer()
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (!user) return null
        const proof = await supabase.rpc('has_email_otp_session')
        return proof.data === true && !proof.error ? user : null
      } catch {
        return null
      }
    })(),
    AUTH_MS,
    null,
  )
}

export async function getCurrentProfile(): Promise<CurrentProfile | null> {
  if (!hasSupabaseConfig()) return null
  return withTimeout(
    (async () => {
      try {
        const supabase = await createSupabaseServer()
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (!user) return null
        const proof = await supabase.rpc('has_email_otp_session')
        if (proof.error || proof.data !== true) return null
        const identity = user as AuthIdentity
        const { data } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle()
        const profile: Profile = (data as Profile | null) ?? {
          id: identity.id,
          role: 'parent' as const,
          full_name: identity.user_metadata?.full_name || '',
          email: identity.email ?? null,
          phone: null,
          avatar_url: null,
          created_at: identity.created_at,
        }
        let isOwner = false
        if (profile.role === 'admin') {
          const permissions = await supabase.rpc('staff_permissions')
          if (permissions.error || permissions.data?.isActive !== true) return null
          isOwner = permissions.data.isOwner === true
        }
        // Ownership uses the identity returned by Auth, never editable profile data.
        return {
          ...profile,
          is_owner: isOwner,
          email: identity.email ?? null,
          emailConfirmed: emailOwnershipProven(identity),
        }
      } catch {
        return null
      }
    })(),
    AUTH_MS,
    null,
  )
}

export async function requireProfile(roles?: UserRole[]) {
  const profile = await getCurrentProfile()
  if (!profile) redirect('/login')
  if (roles && !roles.includes(profile.role)) redirect('/')
  return profile
}

export async function requireAdminProfile() {
  const profile = await getCurrentProfile()
  if (!profile || profile.role !== 'admin') return null
  return profile
}

export async function requireOwnerProfile() {
  const profile = await requireAdminProfile()
  return profile?.is_owner ? profile : null
}
