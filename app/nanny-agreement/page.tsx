import PageShell from '@/components/PageShell'
import AgreementText from '@/components/AgreementText'
import { NANNY_AGREEMENT_PDF, NANNY_AGREEMENT_VERSION } from '@/lib/nanny-agreement-rules'

export const metadata = { title: 'Nanny participation agreement | VacayNanny' }

export default function NannyAgreementPage() {
  return <PageShell><main className="agreement-page sec-inner">
    <p className="eyebrow">Nanny onboarding · {NANNY_AGREEMENT_VERSION}</p>
    <h1>Read your participation <em>agreement</em></h1>
    <p>Read the complete agreement here, complete your application and payout details, then tick the mandatory acceptance checkbox and submit. Your accepted copy is generated automatically and stored securely.</p>
    <div className="booking-actions"><a className="btn-coral" href="/become-a-nanny">Complete your application</a><a className="btn-ghost" href="/become-a-nanny">Return to your application</a><a className="btn-ghost" href={NANNY_AGREEMENT_PDF} download>Keep a reference copy (optional)</a></div>
    <AgreementText />
  </main></PageShell>
}
