import { useEffect, useState } from 'react'
import type { Rank } from '../types'
import { useApp } from '../lib/context'
import { Icon, Seg } from './ui'

const monthStart = (back: number) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() - back, 1) }
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
const label = (d: Date) => d.toLocaleDateString('de-DE', { month: 'long' })

/** Monatswertung über alle Athleten: wer war am häufigsten trainieren? */
export function Ranking() {
  const { data, store } = useApp()
  const [back, setBack] = useState<'0' | '1'>('0')
  const [rows, setRows] = useState<Record<string, Rank[] | null>>({})
  useEffect(() => {
    let on = true
    // Ohne Netz bleibt die letzte Wertung stehen
    for (const b of [0, 1]) store.ranking(key(monthStart(b))).then((r) => { if (on) setRows((o) => ({ ...o, [b]: r })) }, () => {})
    return () => { on = false }
  }, [store, data])
  const list = rows[back]
  if (!list || !data.athletes.length) return null
  const last = back === '1', trained = list.some((r) => r.days > 0)
  return (
    <section className="ranking">
      <div className="title"><h2>Monatswertung</h2></div>
      <Seg label="Monat" value={back} onChange={setBack} options={[['0', label(monthStart(0))], ['1', label(monthStart(1))]]} />
      {trained ? <ol className="list">{list.map((r, i) => (
        <li key={i} className={`row ${r.me ? 'me' : ''}`}><span className="place">{r.days > 0 ? `${r.place}.` : ''}</span>
          <span className="grow"><b>{r.name}{r.me ? ' (du)' : ''}</b>{last && r.place === 1 && <small>Monatssieg</small>}</span>
          {r.place === 1 && r.days > 0 && <Icon name="star" />}<span>{r.days} {r.days === 1 ? 'Training' : 'Trainings'}</span></li>))}</ol>
        : <p className="empty">{last ? 'In diesem Monat hat noch niemand mit der App trainiert.' : 'Diesen Monat hat noch niemand trainiert. Wer macht den Anfang?'}</p>}
      <p className="hint">Höchstens ein Training pro Tag zählt.{data.role === 'coach' ? ' Athleten sehen nur die ersten drei Plätze und sich selbst.' : ''}</p>
    </section>
  )
}
