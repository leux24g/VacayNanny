import agreement from '@/lib/nanny-agreement-content.json'

export default function AgreementText() {
  return <div className="agreement-inline-text" tabIndex={0} aria-label="Full nanny agreement">
    {agreement.pages.map((text, index) => <section key={index} aria-label={`Agreement page ${index + 1}`}>
      <p className="eyebrow">Page {index + 1} of {agreement.pages.length}</p>
      <pre>{text}</pre>
    </section>)}
  </div>
}
