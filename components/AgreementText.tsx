import agreement from '@/lib/nanny-agreement-current.json'
import styles from './AgreementText.module.css'

export default function AgreementText() {
  return <article className={styles.document} tabIndex={0} aria-label="Full nanny agreement">
    <header className={styles.header}><p className={styles.version}>VACAYNANNY · AGREEMENT {agreement.version}</p><h3>{agreement.title}</h3><p>{agreement.intro}</p></header>
    {agreement.sections.map(section => <section className={styles.section} key={section.number} aria-labelledby={`agreement-section-${section.number}`}>
      <h4 id={`agreement-section-${section.number}`}>{section.number}. {section.title}</h4>
      {section.paragraphs.map((text, index) => <p className={text.startsWith('•') ? styles.bullet : undefined} key={index}>{text}</p>)}
    </section>)}
  </article>
}
