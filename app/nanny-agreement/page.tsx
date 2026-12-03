import PageShell from '@/components/PageShell'
import agreement from '@/lib/nanny-agreement-content.json'
import { NANNY_AGREEMENT_PDF, NANNY_AGREEMENT_VERSION } from '@/lib/nanny-agreement-rules'

export const metadata = { title: 'Nanny participation agreement | VacayNanny' }

export default function NannyAgreementPage() {
  return <PageShell><main className="agreement-page sec-inner">
    <p className="eyebrow">Nanny onboarding · {NANNY_AGREEMENT_VERSION}</p>
    <h1>Read your participation <em>agreement</em></h1>
    <p>Read the agreement below and complete your personal and payout details in your application. After approval, you and your witness sign online in your nanny portal. We create your completed copy automatically; downloading or uploading a document is not required.</p>
    <div className="booking-actions"><a className="btn-coral" href="/nanny#nanny-onboarding">Complete and sign online</a><a className="btn-ghost" href="/become-a-nanny">Return to your application</a><a className="btn-ghost" href={NANNY_AGREEMENT_PDF} download>Keep a reference copy (optional)</a></div>
    {agreement.pages.map((text, index) => <section className="agreement-page-text" key={index} aria-label={`Agreement page ${index + 1}`}><p className="eyebrow">Page {index + 1} of {agreement.pages.length}</p><pre>{text}</pre></section>)}
  </main></PageShell>
}
