'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import AgreementText from './AgreementText'
import { clientFetch } from '@/lib/client-request'
import { DRAFT_KEY } from '@/lib/application-draft'
import { useNannyDraft } from '@/lib/use-nanny-draft'
import { validateOnlineSignature, type OnlineSignatureFields } from '@/lib/online-agreement-rules'

export default function NannyOnlineSignature({ applicationId, legalName, replacing }: { applicationId: string; legalName: string; replacing: boolean }) {
  const router = useRouter()
  const { draft, updateDraft, saveStatus, clearDraft } = useNannyDraft(`${DRAFT_KEY}:signature:${applicationId}`)
  const value = draft.signature
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState('')
  function change(key: keyof OnlineSignatureFields, next: string | boolean) {
    updateDraft(current => ({ ...current, signature: { ...current.signature, [key]: next } }))
  }
  async function sign(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const errors = validateOnlineSignature(value, legalName)
    if (errors.length) { setError(errors[0]); return }
    setBusy(true); setError('')
    try {
      const response = await clientFetch('/api/nanny/agreement/signed', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'Could not save your signed agreement.')
      await clearDraft()
      setSaved('Your agreement was signed online and submitted for review. Your completed copy is ready below.')
      router.refresh()
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not connect. Your draft is retained; please retry.') }
    finally { setBusy(false) }
  }
  return <form className="online-signature" onSubmit={sign}>
    <h4>{replacing ? 'Replace your pending agreement online' : 'Complete and sign your agreement online'}</h4>
    <p>Your verified application supplies your identity and contact details, approved tier and payout details. You and an independent witness can sign here. No download or upload is required.</p>
    <p role="status" className="draft-status">{saveStatus}</p>
    <details className="padded-disclosure"><summary>Read the agreement before signing</summary><AgreementText /></details>
    <fieldset disabled={busy || Boolean(saved)}>
      <legend>Your electronic signature</legend>
      <p>Legal name on your application: <strong>{legalName}</strong></p>
      <div className="field"><label htmlFor="online-signer">Type your full legal name to sign</label><input id="online-signer" autoComplete="name" maxLength={120} value={value.signerName} onChange={e => change('signerName', e.target.value)} required /></div>
      {value.signerName && <p className="signature-preview" aria-label="Signature preview">{value.signerName}</p>}
      <label className="agreement-consent"><input type="checkbox" checked={value.signatureConsent} onChange={e => change('signatureConsent', e.target.checked)} required /><span>I have read and accept this agreement. I intend my typed full name to be my electronic signature.</span></label>
      <div className="field"><label htmlFor="online-witness">Witness full name</label><input id="online-witness" autoComplete="off" maxLength={120} value={value.witnessName} onChange={e => change('witnessName', e.target.value)} required /></div>
      <div className="field"><label htmlFor="online-witness-signature">Witness: type your full name to sign</label><input id="online-witness-signature" autoComplete="off" maxLength={120} value={value.witnessSignature} onChange={e => change('witnessSignature', e.target.value)} required /></div>
      <label className="agreement-consent"><input type="checkbox" checked={value.witnessConsent} onChange={e => change('witnessConsent', e.target.checked)} required /><span>Witness: I personally witnessed the nanny signing this agreement and intend my own typed name to be my electronic signature. The nanny has not signed on my behalf.</span></label>
      <p className="field-hint">The platform records the signing date, agreement version and your verified account. The owner reviews the agreement before activation.</p>
      <button className="btn-coral" type="submit">{busy ? 'Saving signed agreement…' : 'Sign and submit agreement'}</button>
    </fieldset>
    {error && <p role="alert" className="field-error-msg">{error}</p>}
    {saved && <p role="status">{saved}</p>}
  </form>
}
