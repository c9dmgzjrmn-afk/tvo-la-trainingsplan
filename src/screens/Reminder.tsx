import { useEffect, useState } from 'react'
import type { Reminder, ReminderState } from '../types'
import { useApp } from '../lib/context'
import { Seg } from '../components/ui'

type When = 'same' | 'before' | 'none'
const PRESET: Record<When, Reminder> = { same: { time: '07:00', dayBefore: false }, before: { time: '19:00', dayBefore: true }, none: { time: null, dayBefore: false } }

/** Mitteilungen auf diesem Handy: Erinnerung ans Training (Athleten) und Monatssieger (alle) */
export function ReminderSettings() {
  const { data, store, act } = useApp()
  const athlete = data.role === 'athlete'
  const [s, setS] = useState<ReminderState | null>(null)
  const [r, setR] = useState<Reminder>(athlete ? PRESET.same : PRESET.none)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let on = true
    store.reminder().then((x) => { if (on) { setS(x); if (x.value) setR(x.value) } }, () => {})
    return () => { on = false }
  }, [store])
  const set = async (value: Reminder | null) => {
    setBusy(true)
    if (await act(() => store.setReminder(value), value ? 'Mitteilungen gespeichert.' : 'Mitteilungen sind aus.')) setS({ can: 'yes', value })
    setBusy(false)
  }
  const saved = s?.value, same = saved?.time === r.time && saved.dayBefore === r.dayBefore
  return (
    <section className="reminder">
      <h2>Mitteilungen</h2>
      {!s && <p className="hint">Dafür brauchst du Internet.</p>}
      {s?.can === 'install' && <p>Auf dem iPhone geht das nur, wenn die App auf dem Home-Bildschirm liegt: In Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“ tippen. Öffne die App danach von dort und melde dich {athlete ? 'mit deinem Code ' : ''}an.</p>}
      {s?.can === 'no' && <p>Dieser Browser kann keine Mitteilungen anzeigen. Öffne die App in Chrome.</p>}
      {s?.can === 'setup' && <p>Mitteilungen sind noch nicht eingerichtet.{athlete ? ' Dein Trainer muss sie erst freischalten.' : ''}</p>}
      {s?.can === 'yes' && <>
        <p>Am Ersten des Monats um 9 Uhr erfährst du, wer im Vormonat am häufigsten trainiert hat.</p>
        {athlete && <div className="field">Erinnerung ans Training
          <Seg<When> label="Erinnerung ans Training" value={r.time === null ? 'none' : r.dayBefore ? 'before' : 'same'} onChange={(v) => setR(PRESET[v])} options={[['same', 'Am Trainingstag'], ['before', 'Am Tag vorher'], ['none', 'Keine']]} /></div>}
        {athlete && r.time !== null && <label className="field">Uhrzeit<input id="remind-at" type="time" required value={r.time} onChange={(e) => e.target.value && setR({ ...r, time: e.target.value })} /></label>}
        {(!saved || !same) && <button className="btn primary wide" disabled={busy} onClick={() => void set(r)}>{saved ? 'Änderung speichern' : 'Mitteilungen einschalten'}</button>}
        {saved && <><button className="btn wide" onClick={() => void act(() => store.testReminder(), 'Die Testmitteilung kommt gleich.')}>Testmitteilung schicken</button>
          <button className="btn wide danger-text" disabled={busy} onClick={() => void set(null)}>Mitteilungen ausschalten</button></>}
      </>}
    </section>
  )
}
