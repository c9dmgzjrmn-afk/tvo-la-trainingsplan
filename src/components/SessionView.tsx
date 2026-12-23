import type { Session } from '../types'
import { longDate, minutes, num, setText } from '../lib/format'
import { compliance, records, setMet, volume } from '../lib/stats'
import { Icon } from './ui'

/** Ein Training mit SOLL und IST nebeneinander */
export function SessionView({ s, sessions }: { s: Session; sessions: Session[] }) {
  const best = records(sessions, s), c = compliance(s), vol = volume(s.entries)
  return (
    <>
      <dl className="facts">
        <div><dt>SOLL erreicht</dt><dd>{c.met} von {c.total}</dd></div>
        {s.finishedAt && <div><dt>Dauer</dt><dd>{minutes(s.startedAt, s.finishedAt)} Min.</dd></div>}
        {vol > 0 && <div><dt>Bewegt</dt><dd>{num(Math.round(vol))} kg</dd></div>}
        {s.rpe && <div><dt>Anstrengung</dt><dd>{s.rpe} von 10</dd></div>}
      </dl>
      <p className="hint">{longDate(s.startedAt)}{s.finishedAt ? '' : ', noch nicht beendet'}</p>
      {s.note && <blockquote>{s.note}</blockquote>}
      {best.length > 0 && <section className="bests"><h3><Icon name="star" />{best.length === 1 ? 'Neue Bestleistung' : `${best.length} neue Bestleistungen`}</h3>
        <ul>{best.map((b) => <li key={b.id}><span>{b.name}</span><span><b>{b.text}</b> <small>vorher {b.before}</small></span></li>)}</ul></section>}
      {s.entries.map((e) => (
        <section key={e.itemId} className="result">
          <h3>{e.name}</h3>
          <table><thead><tr><th>Satz</th><th>SOLL</th><th>IST</th><th><span className="sr">Erreicht</span></th></tr></thead>
            <tbody>{e.sets.map((x, i) => (
              <tr key={i}><td>{i + 1}</td><td>{setText(x.targetReps, x.targetWeight, e.unit)}</td>
                <td className={x.done ? 'strong' : 'muted'}>{x.done ? setText(x.reps, x.weight, e.unit) : 'ausgelassen'}</td>
                <td className={setMet(x) ? 'met' : ''}>{setMet(x) ? <><Icon name="check" /><span className="sr">ja</span></> : <span className="sr">nein</span>}</td></tr>
            ))}</tbody></table>
        </section>
      ))}
    </>
  )
}

export function SessionRow({ s, name, onClick }: { s: Session; name?: string; onClick: () => void }) {
  const c = compliance(s)
  return (
    <button className="row" onClick={onClick}>
      <span className="grow"><b>{name ?? s.planTitle}</b><small>{name ? `${s.planTitle}, ` : ''}{longDate(s.startedAt)}</small></span>
      {s.finishedAt ? <span className="score" aria-label={`${c.pct} Prozent der Sätze nach SOLL`}><b>{c.pct} %</b><i><i style={{ width: `${c.pct}%` }} /></i></span> : <span className="live">läuft</span>}
      <Icon name="next" />
    </button>
  )
}
