'use client'

import { useEffect, useRef, useState } from 'react'
import { formatTime, timeParts, timeValue, type TimePeriod } from '@/lib/working-hours'
import styles from './TimePicker.module.css'

export default function TimePicker({ id, label, value, onChange, disabled = false, defaultTime = '08:00' }: {
  id: string; label: string; value: string; onChange: (value: string) => void; disabled?: boolean; defaultTime?: string
}) {
  const root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null), hourInput = useRef<HTMLSelectElement>(null)
  const [open, setOpen] = useState(false), [hour, setHour] = useState('8'), [period, setPeriod] = useState<TimePeriod>('AM')
  const expanded = open && !disabled
  useEffect(() => {
    if (!expanded) return
    const frame = requestAnimationFrame(() => {
      root.current?.querySelector<HTMLElement>('[role=dialog]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      hourInput.current?.focus({ preventScroll: true })
    })
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => { cancelAnimationFrame(frame); document.removeEventListener('pointerdown', outside) }
  }, [expanded])
  function show() {
    const parts = timeParts(value) || timeParts(defaultTime)!
    setHour(parts.hour); setPeriod(parts.period); setOpen(true)
  }
  function close() { setOpen(false); trigger.current?.focus() }
  return <div className={styles.picker} ref={root} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}>
    <button ref={trigger} id={id} type="button" className={styles.trigger} disabled={disabled}
      aria-label={`${label}: ${value ? formatTime(value) : 'Select time'}`} aria-haspopup="dialog" aria-expanded={expanded} aria-controls={expanded ? `${id}-picker` : undefined}
      onClick={() => expanded ? close() : show()} onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); show() } }}>
      <span>{value ? formatTime(value) : 'Select time'}</span>
      <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
    </button>
    {expanded && <div id={`${id}-picker`} role="dialog" aria-label={`Choose ${label.toLowerCase()}`} className={styles.popover}
      onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() } }}>
      <div className={styles.period} role="group" aria-label="AM or PM">
        {(['AM', 'PM'] as const).map(choice => <button type="button" key={choice} aria-pressed={period === choice} onClick={() => setPeriod(choice)}>{choice}</button>)}
      </div>
      <div className={styles.selects}>
        <div><label htmlFor={`${id}-hour`}>Hour</label><select ref={hourInput} id={`${id}-hour`} value={hour} onChange={event => setHour(event.target.value)}>
          {Array.from({ length: 12 }, (_, index) => String(index + 1)).map(choice => <option key={choice}>{choice}</option>)}
        </select></div>
        <div><label htmlFor={`${id}-minute`}>Minutes</label><select id={`${id}-minute`} value="" onChange={event => { if (event.target.value) { onChange(timeValue(hour, event.target.value, period)); close() } }}>
          <option value="" disabled>—</option>
          {Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0')).map(choice => <option key={choice}>{choice}</option>)}
        </select></div>
      </div>
      <p className={styles.hint}>Select minutes to apply the time.</p>
      {value && <button type="button" className={styles.clear} onClick={() => { onChange(''); close() }}>Clear time</button>}
    </div>}
  </div>
}
