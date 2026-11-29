import type { CurrentProfile } from './auth'

export function isWorkspaceOwner(profile: Pick<CurrentProfile, 'role' | 'is_owner'> | null | undefined) {
  return profile?.role === 'admin' && profile.is_owner === true
}

/** Financial records are removed before an operational response crosses the server boundary. */
export function operationalRecord<T>(value: T, owner: boolean): T {
  if (owner || value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(item => operationalRecord(item, false)) as T
  const result: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (/(amount|payment|payout|commission|revenue|fee|salary|authorization_url|guest_access_token_hash|quote_summary)/i.test(key)) continue
    result[key] = operationalRecord(entry, false)
  }
  return result as T
}
