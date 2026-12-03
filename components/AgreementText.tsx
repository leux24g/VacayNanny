import Image from 'next/image'
import agreement from '@/lib/nanny-agreement-current.json'
import presentation from '@/lib/agreement-presentation.json'
import {agreementFont} from '@/lib/agreement-font'
import styles from './AgreementText.module.css'

function Paragraphs({paragraphs}:{paragraphs:string[]}) {
  const blocks:React.ReactNode[]=[]
  for(let i=0;i<paragraphs.length;i++) {
    if(!paragraphs[i].startsWith('•')) {blocks.push(<p key={i}>{paragraphs[i]}</p>);continue}
    const start=i,items:string[]=[]
    while(i<paragraphs.length&&paragraphs[i].startsWith('•'))items.push(paragraphs[i++].replace(/^•\s*/,''))
    i--;blocks.push(<ul key={start}>{items.map((text,index)=><li key={index}>{text}</li>)}</ul>)
  }
  return blocks
}
export default function AgreementText() {
  return <article className={`${agreementFont.className} ${styles.document}`} tabIndex={0} aria-label="Full nanny agreement">
    <p className={styles.runningHeader}>{presentation.runningHeader}</p>
    <header className={styles.header}>
      <div className={styles.brand}><Image src="/brand/v2/vacaynanny-icon-original.png" alt="" width={60} height={60}/><div><p className={styles.brandName}>{presentation.brandName}</p><p className={styles.tagline}>{presentation.tagline}</p></div></div>
      <h3>{agreement.title}</h3><p className={styles.subtitle}>{presentation.subtitle}</p>
    </header>
    <div className={styles.introduction}>{presentation.callouts.map(box=><aside className={`${styles.callout} ${styles[box.tone]}`} key={box.title} aria-label={box.title}><p className={styles.calloutTitle}>{box.title}</p><p>{box.text}</p></aside>)}</div>
    {agreement.sections.map(section=><section className={styles.section} key={section.number} aria-labelledby={`agreement-section-${section.number}`}>
      <h4 id={`agreement-section-${section.number}`}>{section.number}. {section.title}</h4>
      {section.number===10?<><Paragraphs paragraphs={section.paragraphs.slice(0,1)}/><table className={styles.commission}><caption>Commission across approved tiers</caption><thead><tr><th scope="col" aria-label="Approved tier"><span className={styles.fullLabel}>Approved tier</span><span className={styles.shortLabel} aria-hidden="true">Tier</span></th><th scope="col" aria-label="VacayNanny commission"><span className={styles.fullLabel}>VacayNanny commission</span><span className={styles.shortLabel} aria-hidden="true">Platform</span></th><th scope="col" aria-label="Nanny share"><span className={styles.fullLabel}>Nanny share</span><span className={styles.shortLabel} aria-hidden="true">Nanny</span></th></tr></thead><tbody>{['Bronze','Silver','Gold'].map(tier=><tr key={tier}><th scope="row">{tier}</th><td>22%</td><td>78%</td></tr>)}</tbody></table><Paragraphs paragraphs={section.paragraphs.slice(1)}/></>:<Paragraphs paragraphs={section.paragraphs}/>}
    </section>)}
    <aside className={`${styles.callout} ${styles.green}`} aria-label={presentation.consentRecord.title}><p className={styles.calloutTitle}>{presentation.consentRecord.title}</p><p>{presentation.consentRecord.text}</p></aside>
    <div className={styles.activation}><h4>{presentation.activation.title}</h4><p>{presentation.activation.text}</p></div>
    <footer className={styles.footer}><span>{presentation.footer}</span><span>Agreement version {agreement.version}</span></footer>
  </article>
}
