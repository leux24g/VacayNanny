'use client'

import {clientFetch,clientJson} from '@/lib/client-request'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { RegisteredAccount, UserRole } from '@/lib/types'

const ROLES: UserRole[] = ['parent', 'nanny', 'admin']
const FILTERS: Array<{ id: UserRole | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'parent', label: 'Families' },
  { id: 'nanny', label: 'Nannies' },
  { id: 'admin', label: 'Admins' },
]

function roleLabel(role: UserRole) {
  switch (role) {
    case 'parent':
      return 'Family'
    case 'nanny':
      return 'Nanny'
    case 'admin':
      return 'Admin'
    default: {
      const _never: never = role
      return _never
    }
  }
}

function when(iso: string | null) {
  if (!iso) return 'Never'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })
}

export default function AdminTeam({
  accounts,
  adminId,
  publishedUserIds,
}: {
  accounts: RegisteredAccount[]
  adminId: string
  publishedUserIds: string[]
}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [notice,setNotice]=useState('')
  const [renderTime]=useState(()=>Date.now())
  const [invitations,setInvitations]=useState<Array<{id:string;email:string;expires_at:string;accepted_at:string|null;revoked_at:string|null}>>([])
  useEffect(()=>{void clientFetch('/api/admin/team').then(async r=>{if(!r.ok)throw new Error('Team invitations could not be loaded.');const d=await clientJson(r);setInvitations(d.invitations||[])}).catch(e=>setError(e.message))},[accounts])
  async function manage(id:string,action:string){setBusy(id);setError('');try{const r=await clientFetch('/api/admin/team',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,action})});const d=await clientJson(r);if(!r.ok)throw new Error(d.error);setNotice('Access updated.');router.refresh()}catch(e){setError(e instanceof Error?e.message:'Could not update access.')}finally{setBusy(null)}}


  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return accounts.filter(account => {
      if (roleFilter !== 'all' && account.role !== roleFilter) return false
      if (!q) return true
      return [account.fullName, account.email, account.phone].some(part => (part || '').toLowerCase().includes(q))
    })
  }, [accounts, query, roleFilter])

  async function approve(userId: string) {
    setBusy(userId)
    setError('')
    try {
      const res = await clientFetch('/api/admin/nannies/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(json.error || 'Could not approve this profile.')
        return
      }
      router.refresh()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not connect. Please retry.')
    } finally {
      setBusy(null)
    }
  }

  async function setRole(id: string, role: UserRole) {
    setBusy(id)
    setError('')
    try {
      const res = await clientFetch('/api/admin/team', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, role }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(json.error || 'Could not change this role.')
        return
      }
      router.refresh()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not connect. Please retry.')
    } finally {
      setBusy(null)
    }
  }

  if (accounts.length === 0) {
    return (
      <div className="ops-empty">
        <h3>No registered accounts</h3>
        <p>People who create a login show up here with the date they registered and the last time they signed in.</p>
      </div>
    )
  }

  return (
    <div className="ops-stack">
      <form className="form-card" onSubmit={async event=>{event.preventDefault();const form=event.currentTarget,email=String(new FormData(form).get('email')||'');setBusy('invite');setError('');try{const r=await clientFetch('/api/admin/team',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email})});const d=await clientJson(r);if(!r.ok)throw new Error(d.error);setNotice(d.message);form.reset();router.refresh()}catch(e){setError(e instanceof Error?e.message:'Could not invite administrator.')}finally{setBusy(null)}}}><h3>Invite an administrator</h3><p>Each person uses their own verified account. Financial access is reserved for the owner.</p><label>Email address<input name="email" type="email" maxLength={254} required/></label><button className="btn-coral" disabled={busy==='invite'}>Send invitation</button></form>
      {notice&&<p role="status">{notice}</p>}
      {!!invitations.length&&<details className="padded-disclosure"><summary>Team invitations</summary>{invitations.map(invite=><div key={invite.id}><p>{invite.email} · {invite.accepted_at?'Accepted':invite.revoked_at?'Revoked':Date.parse(invite.expires_at)<renderTime?'Expired':'Pending'}</p>{!invite.accepted_at&&!invite.revoked_at&&<button className="btn-ghost" disabled={busy===invite.id} onClick={()=>manage(invite.id,'revoke_invitation')}>Revoke invitation</button>}</div>)}</details>}

      <p className="ops-note">Every login, including people who registered before profiles existed. Family and nanny come from the account role.</p>
      <div className="ops-filters">
        <div className="ops-filter-pills" role="tablist" aria-label="Account type">
          {FILTERS.map(filter => {
            const count = filter.id === 'all'
              ? accounts.length
              : accounts.filter(account => account.role === filter.id).length
            return (
              <button
                key={filter.id}
                type="button"
                role="tab"
                aria-selected={roleFilter === filter.id}
                className={roleFilter === filter.id ? 'active' : ''}
                onClick={() => setRoleFilter(filter.id)}
              >
                {filter.label} ({count})
              </button>
            )
          })}
        </div>
        <input
          type="text"
          className="ops-search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search name or email"
          aria-label="Search accounts"
        />
      </div>
      {error && <p className="field-error-msg">{error}</p>}
      {shown.length === 0 && <p className="ops-note">No accounts match that search.</p>}
      {shown.map(account => (
        <article className="ops-card" key={account.id}>
          <header className="ops-card-head">
            <div>
              <h3>{account.fullName || 'Unnamed account'}{account.id === adminId ? ' · You' : ''}</h3>
              <p>{account.email || 'No email'}{account.phone ? ` · ${account.phone}` : ''}</p>
            </div>
            <span className={`ops-pill${account.role === 'admin' ? ' is-live' : ''}`}>{account.isOwner?'Owner':account.staffActive===false?'Access inactive':roleLabel(account.role)}</span>
          </header>
          <p className="ops-meta">Registered {when(account.registeredAt)}</p>
          <p className="ops-meta">Last login {when(account.lastSignInAt)}</p>
          {!account.hasProfile && <p className="ops-note">No saved profile yet. Choosing a role here creates one.</p>}
          {account.role === 'nanny' && !publishedUserIds.includes(account.id) && (
            <div className="ops-card-actions">
              <button className="btn-coral" disabled={busy === account.id} onClick={() => approve(account.id)}>
                {busy === account.id ? 'Approving…' : 'Activate profile'}
              </button>
            </div>
          )}
          {!account.isOwner&&(account.role==='admin'||account.staffActive===false)&&<div className="booking-actions"><button className="btn-ghost" disabled={busy===account.id} onClick={()=>manage(account.id,account.staffActive===false?'activate':'deactivate')}>{account.staffActive===false?'Activate administrator':'Deactivate administrator'}</button><button className="btn-ghost" disabled={busy===account.id} onClick={()=>manage(account.id,'remove')}>Remove admin access</button></div>}
          <label className="ops-status-field">
            <span>Role</span>
            <select
              aria-label={`Role for ${account.fullName || account.email || 'account'}`}
              value={account.role}
              disabled={busy === account.id || account.isOwner}
              onChange={e => {
                const next = e.target.value
                if (next === 'parent' || next === 'nanny' || next === 'admin') setRole(account.id, next)
              }}
            >
              {ROLES.map(role => (
                <option key={role} value={role}>{roleLabel(role)}</option>
              ))}
            </select>
          </label>
        </article>
      ))}
    </div>
  )
}
