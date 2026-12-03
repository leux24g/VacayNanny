'use client'

import { NANNY_AGREEMENT_CONSENT, TIER_COMMISSION, type AgreementFields } from '@/lib/nanny-agreement-rules'
import {ApplicationField as ValidatedField} from './ApplicationValidation'
import AgreementText from './AgreementText'
import styles from './AgreementText.module.css'

export default function NannyAgreementFields({ value, onChange, legalName }: {
  value: AgreementFields
  onChange: (next: AgreementFields) => void
  legalName: string
}) {
  const field = (key: keyof AgreementFields, next: string | boolean) => onChange({ ...value, [key]: next })
  return (
    <fieldset className="agreement-fields">
      <legend>Nanny agreement &amp; payout details</legend>
      <p>Read the full agreement before accepting. Your legal name, identity number, phone and email come from this application. An account can be created only after your application and acceptance are saved.</p>
      <details className={styles.reader} open><summary>Read the full agreement</summary><AgreementText /></details>
      <details className="agreement-commercial padded-disclosure">
        <summary>Commission and payout terms</summary>
        <table><caption>One commission rate for every category</caption><thead><tr><th scope="col">Approved tier</th><th scope="col">Platform commission</th><th scope="col">Nanny share</th></tr></thead><tbody>
          {Object.entries(TIER_COMMISSION).map(([tier, rate]) => <tr key={tier}><th scope="row">{tier[0].toUpperCase() + tier.slice(1)}</th><td>{rate.commission}</td><td>{rate.payout}</td></tr>)}
        </tbody></table>
        <p>The flat 22% commission applies to the entire booking value, including additional hours, days, overnight care, specialist supplements and all agreed paid add-ons. Your allocation is 78%. There is no separate KES 60 booking fee or adjustment. Your payment must be processed within 24 hours after completed care has been verified.</p>
      </details>
      <p className="info-note">Acceptance will be recorded for <strong>{legalName || 'the full legal name in your application'}</strong>. Correct your application details before submitting if needed.</p>
      <ValidatedField field="payoutMethod" className="field"><label htmlFor="payout-method">Payout method</label><select id="payout-method" value={value.payoutMethod} onChange={e => onChange({ ...value, payoutMethod: e.target.value, payoutAccountNumber: '', payoutBankName: '' })} required><option value="">Choose a method</option><option value="mpesa">M-Pesa</option><option value="bank">Bank account</option></select></ValidatedField>
      <ValidatedField field="payoutAccountName" className="field"><label htmlFor="payout-name">Payout account holder name</label><input id="payout-name" value={value.payoutAccountName} onChange={e => field('payoutAccountName', e.target.value)} maxLength={120} required /></ValidatedField>
      {value.payoutMethod === 'bank' && <ValidatedField field="payoutBankName" className="field"><label htmlFor="payout-bank">Bank name</label><input id="payout-bank" value={value.payoutBankName} onChange={e => field('payoutBankName', e.target.value)} maxLength={100} required /></ValidatedField>}
      <ValidatedField field="payoutAccountNumber" className="field"><label htmlFor="payout-number">{value.payoutMethod === 'bank' ? 'Bank account number' : 'M-Pesa number'}</label><input id="payout-number" type={value.payoutMethod === 'bank' ? 'text' : 'tel'} value={value.payoutAccountNumber} onChange={e => field('payoutAccountNumber', e.target.value)} maxLength={40} required aria-describedby="payout-privacy" /><p id="payout-privacy" className="field-hint">Stored privately for verification. Never enter a PIN, password or verification code.</p></ValidatedField>
      <ValidatedField field="agreementAccepted" className=""><label className="agreement-consent"><input type="checkbox" checked={value.agreementAccepted} onChange={e => field('agreementAccepted', e.target.checked)} required /><span>{NANNY_AGREEMENT_CONSENT}</span></label></ValidatedField>
      <p className="field-hint">Submitting records your identity, acceptance date and time, and exact agreement version. Your accepted copy is generated and stored securely. No separate signatures or witness sign-off are required.</p>
    </fieldset>
  )
}
