'use client'

import TimePicker from './TimePicker'
import styles from './WorkingHoursFields.module.css'

export type WorkingHoursValue = { anytime: boolean; earliest: string; latest: string }

export default function WorkingHoursFields({ id, value, onChange }: {
  id: string; value: WorkingHoursValue; onChange: (value: WorkingHoursValue) => void
}) {
  return <fieldset className={styles.hours} aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`}>
    <div className={styles.heading}>
      <h3 id={`${id}-title`}>Working Hours</h3>
      <label className={`${styles.anytime} ${value.anytime ? styles.selected : ''}`}>
        <input type="checkbox" aria-controls={`${id}-range`} aria-describedby={`${id}-hint`} checked={value.anytime} onChange={event => onChange({ ...value, anytime: event.target.checked })}/><span>Anytime</span>
      </label>
    </div>
    <p id={`${id}-hint`} className={styles.hint}>{value.anytime ? 'Any start or finish time on your available days. Specific times are switched off.' : 'Choose your earliest start and latest finish, or select Anytime if you’re flexible.'}</p>
    <div id={`${id}-range`} className={styles.range}>
      <div><label className={styles.label} htmlFor={`${id}-start`}>Earliest Start Time</label><TimePicker key={String(value.anytime)} id={`${id}-start`} label="Earliest Start Time" disabled={value.anytime} value={value.earliest} onChange={earliest => onChange({ ...value, earliest })}/></div>
      <div><label className={styles.label} htmlFor={`${id}-end`}>Latest End Time</label><TimePicker key={String(value.anytime)} id={`${id}-end`} label="Latest End Time" disabled={value.anytime} defaultTime="17:00" value={value.latest} onChange={latest => onChange({ ...value, latest })}/></div>
    </div>
  </fieldset>
}
