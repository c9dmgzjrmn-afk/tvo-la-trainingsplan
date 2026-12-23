import { useEffect, useState } from 'react'
import type { Reminder, ReminderState } from '../types'
import { useApp } from '../lib/context'
import { Seg } from '../components/ui'

/** Erinnerung am Trainingstag, stellt jeder Athlet auf seinem Handy selbst ein */
export function ReminderSettings() {
  const { store, act } = useApp()
  const [s, setS] = useState<ReminderState | null>(null)
  const [r, setR] = useState<Reminder>({ time: '07:00', dayBefore: false })
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let on = true
    store.reminder().then((x) => { if (on) { setS(x); if (x.value) setR(x.value) } }, () => {})
    return () => { on = false }
  }, [store])
  const set = async (value: Reminder | null) => {
    setBusy(true)
    if (await act(() => store.setReminder(value), value ? 'Erinnerung gespeichert.' : 'Erinnerung ist aus.')) setS({ can: 'yes', value })
    setBusy(false)
  }
  const saved = s?.value, same = saved?.time === r.time && saved.dayBefore === r.dayBefore
  return (
    <section className="reminder">
      <h2>Erinnerung ans Training</h2>
      {!s && <p className="hint">Dafür brauchst du Internet.</p>}
      {s?.can === 'install' && <p>Auf dem iPhone geht das nur, wenn die App auf dem Home-Bildschirm liegt: In Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“ tippen. Öffne die App danach von dort und melde dich mit deinem Code an.</p>}
      {s?.can === 'no' && <p>Dieser Browser kann keine Mitteilungen anzeigen. Öffne die App in Chrome.</p>}
      {s?.can === 'setup' && <p>Erinnerungen sind noch nicht eingerichtet. Dein Trainer muss sie erst freischalten.</p>}
      {s?.can === 'yes' && <>
        <p>Du bekommst an deinen Trainingstagen eine Mitteilung aufs Handy.</p>
        <Seg label="Wann erinnern" value={r.dayBefore ? 'before' : 'same'} onChange={(v) => setR({ time: v === 'before' ? '19:00' : '07:00', dayBefore: v === 'before' })} options={[['same', 'Am Trainingstag'], ['before', 'Am Tag vorher']]} />
        <label className="field">Uhrzeit<input id="remind-at" type="time" required value={r.time} onChange={(e) => e.target.value && setR({ ...r, time: e.target.value })} /></label>
        {(!saved || !same) && <button className="btn primary wide" disabled={busy} onClick={() => void set(r)}>{saved ? 'Änderung speichern' : 'Erinnerung einschalten'}</button>}
        {saved && <><button className="btn wide" onClick={() => void act(() => store.testReminder(), 'Die Testmitteilung kommt gleich.')}>Testmitteilung schicken</button>
          <button className="btn wide danger-text" disabled={busy} onClick={() => void set(null)}>Erinnerung ausschalten</button></>}
      </>}
    </section>
  )
}
