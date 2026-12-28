import { useState } from 'react'
import type { Assignment, Exercise, Plan, PlanItem, SetSpec, Team } from '../types'
import { useApp } from '../lib/context'
import { DAYS, isUniform, num, repUnit, setText, setsText, uid } from '../lib/format'
import { lastSets, suggest } from '../lib/stats'
import { period, periodText, phase } from '../lib/period'
import { Confirm, Head, Icon, NumInput, Sheet } from '../components/ui'
import { ExerciseForm } from './Exercises'

export const daysText = (d: number[]) => (d.length ? [...d].sort().map((n) => DAYS[n - 1]).join(', ') : 'jederzeit')

export function PlansScreen({ open }: { open: (id: string | null, copyOf?: string) => void }) {
  const { data } = useApp()
  // Laufende und kommende zuerst, beendete und pausierte ans Ende
  const rank = (p: Plan) => (!p.active ? 2 : phase(period(p)) === 'past' ? 1 : 0)
  const plans = [...data.plans].sort((a, b) => rank(a) - rank(b))
  return (
    <>
      <Head title="Trainingspläne" action={<button className="btn small on-head-btn" onClick={() => open(null)}><Icon name="plus" />Plan</button>} />
      <div className="body">
        {!plans.length && <p className="empty">Noch kein Plan. Lege den ersten an: Übungen wählen, SOLL eintragen, Athleten zuteilen.</p>}
        {plans.map((p) => {
          const teams = data.teams.filter((t) => p.teams.includes(t.id)).map((t) => t.name).join(', ')
          const n = data.assignments.filter((a) => a.planId === p.id).length
          return (
            <article key={p.id} className={`plan ${p.active ? '' : 'off'}`}>
              <button className="plan-main" onClick={() => open(p.id)}>
                <h2>{p.title}</h2>
                <p>{p.home ? 'Alternative für zuhause' : daysText(p.days)}, {n} {n === 1 ? 'Athlet' : 'Athleten'}{p.active ? '' : ', pausiert'}</p>
                {(p.starts || p.ends) && <p>{periodText(period(p))}{phase(period(p)) === 'past' ? ', beendet' : phase(period(p)) === 'later' ? ', geplant' : ''}</p>}
                {teams && <p>{teams}</p>}
                {p.exclusive && <p>Ersetzt die anderen Pläne</p>}
                <ul>{p.items.map((it) => { const e = data.exercises.find((x) => x.id === it.exerciseId); return e && <li key={it.id}><span>{e.name}</span><span>{setsText(it.sets, e.unit)}</span></li> })}</ul>
              </button>
              <button className="btn small" onClick={() => open(null, p.id)}>Als neuen Plan kopieren</button>
            </article>
          )
        })}
      </div>
    </>
  )
}

interface Draft { plan: Plan; weights: Record<string, Assignment['weights']>; dates: Record<string, Pick<Assignment, 'starts' | 'ends'>>; assigned: string[]; split: string[]; dirty: boolean }
// Entwürfe überleben ein versehentliches Zurück
const drafts = new Map<string, Draft>()

export function PlanEditor({ id, copyOf, forAthlete, back }: { id: string | null; copyOf?: string; forAthlete?: string; back: () => void }) {
  const { data, store, act, toast } = useApp()
  const key = id ?? `new-${copyOf ?? ''}-${forAthlete ?? ''}`
  const [d, setD] = useState<Draft>(() => {
    const kept = drafts.get(key)
    if (kept) return kept
    const src = data.plans.find((p) => p.id === (id ?? copyOf))
    const asg = data.assignments.filter((a) => a.planId === src?.id)
    const plan: Plan = src ? { ...structuredClone(src), id: id ?? uid(), title: id ? src.title : `${src.title} Kopie`.slice(0, 60) } : { id: uid(), title: '', note: '', days: [], active: true, items: [], starts: null, ends: null, exclusive: false, teams: [], home: false }
    return {
      plan, dirty: false, assigned: src ? asg.map((a) => a.athleteId) : forAthlete ? [forAthlete] : data.athletes.map((a) => a.id),
      weights: Object.fromEntries(asg.map((a) => [a.athleteId, a.weights])), dates: Object.fromEntries(asg.map((a) => [a.athleteId, { starts: a.starts, ends: a.ends }])), split: plan.items.filter((i) => !isUniform(i.sets)).map((i) => i.id),
    }
  })
  const [pick, setPick] = useState(false)
  const [ask, setAsk] = useState<'leave' | 'delete' | null>(null)
  const change = (x: Partial<Draft>) => { const n = { ...d, ...x, dirty: true }; drafts.set(key, n); setD(n) }
  const setPlan = (x: Partial<Plan>) => change({ plan: { ...d.plan, ...x } })
  const { plan } = d
  const setItem = (it: PlanItem, extra: Partial<Draft> = {}) => change({ plan: { ...plan, items: plan.items.map((x) => (x.id === it.id ? it : x)) }, ...extra })
  const people = data.athletes.filter((a) => d.assigned.includes(a.id))
  const ownDates = people.filter((a) => d.dates[a.id]?.starts || d.dates[a.id]?.ends).length
  const setTeam = (t: Team) => {
    const on = !plan.teams.includes(t.id), teams = on ? [...plan.teams, t.id] : plan.teams.filter((x) => x !== t.id)
    // Beim Abwählen bleibt, wer noch über eine andere gewählte Gruppe dabei ist
    const stay = new Set(data.teams.filter((x) => teams.includes(x.id)).flatMap((x) => x.members))
    change({ plan: { ...plan, teams }, assigned: on ? [...new Set([...d.assigned, ...t.members])] : d.assigned.filter((a) => !t.members.includes(a) || stay.has(a)) })
  }
  const leave = () => { drafts.delete(key); back() }

  const save = async () => {
    if (!plan.title.trim()) return toast('Der Plan braucht noch einen Namen.')
    if (!plan.items.length) return toast('Füge mindestens eine Übung hinzu.')
    if (plan.items.some((i) => i.sets.some((s) => !s.reps))) return toast('Bei einer Übung fehlen die Wiederholungen oder die Zeit.')
    const wrong = (x: { from: string | null; until: string | null }) => Boolean(x.from && x.until && x.until < x.from)
    if (wrong(period(plan))) return toast('Beim Zeitraum liegt das Ende vor dem Beginn.')
    const asg: Assignment[] = d.assigned.filter((a) => data.athletes.some((x) => x.id === a)).map((athleteId) => ({
      planId: plan.id, athleteId, starts: d.dates[athleteId]?.starts ?? null, ends: d.dates[athleteId]?.ends ?? null,
      weights: Object.fromEntries(plan.items.flatMap((it) => {
        const w = d.weights[athleteId]?.[it.id]
        if (!w?.some((x) => x !== null && x !== undefined)) return []
        return [[it.id, it.sets.map((_, i) => (d.split.includes(it.id) ? w[i] ?? null : w[0]))]]
      })),
    }))
    const bad = asg.find((a) => wrong(period(plan, a)))
    if (bad) return toast(`Bei ${data.athletes.find((a) => a.id === bad.athleteId)?.name} liegt das Ende vor dem Beginn.`)
    if (await act(() => store.savePlan({ ...plan, title: plan.title.trim() }, asg), 'Plan gespeichert.')) leave()
  }
  const add = (ex: Exercise) => {
    const sets: SetSpec[] = Array.from({ length: 3 }, () => ({ reps: ex.unit === 'sec' ? 30 : 8, weight: null }))
    setPlan({ items: [...plan.items, { id: uid(), exerciseId: ex.id, sets, rest: 90, note: '', total: true, hands: ex.hands }] }); setPick(false)
  }
  const moveItem = (i: number, by: number) => { const items = [...plan.items]; const [x] = items.splice(i, 1); items.splice(i + by, 0, x); setPlan({ items }) }

  return (
    <>
      <Head title={id ? 'Plan bearbeiten' : 'Neuer Plan'} back={() => (d.dirty ? setAsk('leave') : leave())} action={<button className="btn small on-head-btn" onClick={save}>Speichern</button>} />
      <div className="body">
        <label className="field">Name<input id="plan-title" maxLength={60} placeholder="z. B. Maximalkraft Beine" value={plan.title} onChange={(e) => setPlan({ title: e.target.value })} /></label>
        <label className="switch"><input id="plan-home" type="checkbox" checked={plan.home} onChange={(e) => setPlan(e.target.checked ? { home: true, days: [] } : { home: false })} /><span>Alternative für zuhause, wenn jemand nicht zum Training kommen kann</span></label>
        {!plan.home && <div className="field">Trainingstage<div className="days">{DAYS.map((t, i) => <button key={t} aria-pressed={plan.days.includes(i + 1)} onClick={() => setPlan({ days: plan.days.includes(i + 1) ? plan.days.filter((x) => x !== i + 1) : [...plan.days, i + 1] })}>{t}</button>)}</div><small>Ohne Tag ist der Plan jederzeit dran.</small></div>}
        <div className="field">Für wen?
          {data.teams.length > 0 && <><div className="chips" role="group" aria-label="Gruppen">{data.teams.map((t) => <button key={t.id} aria-pressed={plan.teams.includes(t.id)} onClick={() => setTeam(t)}>{t.name}</button>)}</div>
            <small>Wer später in eine gewählte Gruppe kommt, erhält den Plan automatisch.</small></>}
          <div className="chips" role="group" aria-label="Athleten">
          {data.athletes.length > 1 && <button aria-pressed={people.length === data.athletes.length} onClick={() => change(people.length === data.athletes.length ? { assigned: [], plan: { ...plan, teams: [] } } : { assigned: data.athletes.map((a) => a.id) })}>Alle</button>}
          {data.athletes.map((a) => <button key={a.id} aria-pressed={d.assigned.includes(a.id)} onClick={() => change({ assigned: d.assigned.includes(a.id) ? d.assigned.filter((x) => x !== a.id) : [...d.assigned, a.id] })}>{a.name}</button>)}
          {!data.athletes.length && <small>Du hast noch keine Athleten angelegt.</small>}</div></div>

        <div className="field">Zeitraum
          <Dates id="plan" value={plan} onChange={setPlan} />
          <small>Ohne Datum gilt der Plan unbegrenzt.</small>
          {people.length > 0 && <details>
            <summary>Eigener Zeitraum je Athlet{ownDates ? ` (${ownDates})` : ''}</summary>
            <p className="hint">Leer lassen heißt: Datum von oben.</p>
            {people.map((a) => <div key={a.id} className="own-dates"><b>{a.name}</b><Dates id={a.id} name={a.name} value={d.dates[a.id] ?? { starts: null, ends: null }} onChange={(x) => change({ dates: { ...d.dates, [a.id]: { ...(d.dates[a.id] ?? { starts: null, ends: null }), ...x } } })} /></div>)}
          </details>}
          <label className="switch"><input id="plan-exclusive" type="checkbox" checked={plan.exclusive} onChange={(e) => setPlan({ exclusive: e.target.checked })} /><span>Ersetzt in dieser Zeit alle anderen Pläne, z. B. nach einer Verletzung</span></label>
        </div>

        <div className="title"><h2>Übungen</h2></div>
        {plan.items.map((it, i) => (
          <ItemCard key={it.id} it={it} draft={d} first={!i} last={i === plan.items.length - 1} onItem={setItem} onMove={(by) => moveItem(i, by)}
            onRemove={() => setPlan({ items: plan.items.filter((x) => x.id !== it.id) })}
            onWeight={(aid, w) => change({ weights: { ...d.weights, [aid]: { ...d.weights[aid], [it.id]: w } } })} />
        ))}
        <button className="btn wide dashed" onClick={() => setPick(true)}><Icon name="plus" />Übung hinzufügen</button>
        <label className="field">Hinweis zum Training<textarea id="plan-note" rows={2} maxLength={1000} value={plan.note} placeholder="z. B. Aufwärmen, Technik, Fokus" onChange={(e) => setPlan({ note: e.target.value })} /></label>
        <label className="switch"><input id="plan-active" type="checkbox" checked={plan.active} onChange={(e) => setPlan({ active: e.target.checked })} /><span>Plan ist für die Athleten sichtbar</span></label>
        <button className="btn primary wide" onClick={save}>Plan speichern</button>
        {id && <button className="btn wide danger-text" onClick={() => setAsk('delete')}>Plan löschen</button>}
      </div>
      {pick && <Picker onPick={add} onClose={() => setPick(false)} />}
      {ask === 'leave' && <Confirm title="Änderungen verwerfen?" text="Der Plan ist noch nicht gespeichert." action="Verwerfen" onClose={() => setAsk(null)} onYes={leave} />}
      {ask === 'delete' && <Confirm title="Plan löschen?" text="Die Athleten sehen ihn dann nicht mehr. Bereits gemachte Trainings bleiben erhalten." action="Löschen" onClose={() => setAsk(null)} onYes={async () => { if (await act(() => store.deletePlan(plan.id), 'Plan gelöscht.')) leave() }} />}
    </>
  )
}

type Range = { starts: string | null; ends: string | null }
function Dates({ id, name, value, onChange }: { id: string; name?: string; value: Range; onChange: (x: Partial<Range>) => void }) {
  const who = name ? `${name}: ` : ''
  return (
    <div className="dates">
      <label>Von<input id={`from-${id}`} aria-label={`${who}Von`} type="date" value={value.starts ?? ''} onChange={(e) => onChange({ starts: e.target.value || null })} /></label>
      <label>Bis<input id={`until-${id}`} aria-label={`${who}Bis`} type="date" value={value.ends ?? ''} onChange={(e) => onChange({ ends: e.target.value || null })} /></label>
    </div>
  )
}

function ItemCard({ it, draft, first, last, onItem, onMove, onRemove, onWeight }: {
  it: PlanItem; draft: Draft; first: boolean; last: boolean; onItem: (i: PlanItem, extra?: Partial<Draft>) => void; onMove: (by: number) => void; onRemove: () => void
  onWeight: (athleteId: string, w: (number | null)[]) => void
}) {
  const { data } = useApp()
  const ex = data.exercises.find((e) => e.id === it.exerciseId)
  if (!ex) return null
  const split = draft.split.includes(it.id), kg = ex.unit === 'kg', s0 = it.sets[0]
  const all = (x: Partial<SetSpec>) => onItem({ ...it, sets: it.sets.map((s) => ({ ...s, ...x })) })
  const one = (i: number, x: Partial<SetSpec>) => onItem({ ...it, sets: it.sets.map((s, k) => (k === i ? { ...s, ...x } : s)) })
  const count = (n: number | null) => { const c = Math.min(12, Math.max(1, n ?? 1)); onItem({ ...it, sets: Array.from({ length: c }, (_, i) => it.sets[i] ?? { ...it.sets.at(-1)! }) }) }
  const people = data.athletes.filter((a) => draft.assigned.includes(a.id))
  const own = people.filter((a) => draft.weights[a.id]?.[it.id]?.some((w) => w !== null && w !== undefined)).length
  return (
    <section className="item">
      <header><h3>{ex.name}</h3>
        <button className="ib" disabled={first} onClick={() => onMove(-1)} aria-label={`${ex.name} nach oben`}><Icon name="up" /></button>
        <button className="ib" disabled={last} onClick={() => onMove(1)} aria-label={`${ex.name} nach unten`}><Icon name="down" /></button>
        <button className="ib" onClick={onRemove} aria-label={`${ex.name} entfernen`}><Icon name="trash" /></button></header>
      <div className="grid4">
        <label>Sätze<NumInput integer label="Sätze" value={it.sets.length} onChange={(n) => n && count(n)} /></label>
        {!split && <label>{repUnit(ex.unit)}<NumInput integer label={repUnit(ex.unit)} value={s0.reps || null} onChange={(n) => all({ reps: n ?? 0 })} /></label>}
        {!split && kg && <label>{ex.bar ? 'kg mit Stange' : ex.hands === 'each' ? 'kg pro Hantel' : ex.hands ? 'kg, beide Hanteln' : 'kg'}<NumInput label="Gewicht in kg" placeholder="frei" value={s0.weight} onChange={(weight) => all({ weight })} /></label>}
        <label>Pause (Sek.)<NumInput integer label="Pause in Sekunden" placeholder="keine" value={it.rest} onChange={(rest) => onItem({ ...it, rest })} /></label>
      </div>
      {split && <div className="split">{it.sets.map((s, i) => (
        <div key={i}><span>Satz {i + 1}</span><label><NumInput integer label={`Satz ${i + 1} ${repUnit(ex.unit)}`} value={s.reps || null} onChange={(n) => one(i, { reps: n ?? 0 })} />{repUnit(ex.unit)}</label>
          {kg && <label><NumInput label={`Satz ${i + 1} kg`} placeholder="frei" value={s.weight} onChange={(weight) => one(i, { weight })} />kg</label>}</div>))}</div>}
      <label className="switch"><input id={`split-${it.id}`} type="checkbox" checked={split} onChange={(e) => {
        const on = e.target.checked
        onItem(on ? it : { ...it, sets: it.sets.map(() => ({ ...s0 })) }, { split: on ? [...draft.split, it.id] : draft.split.filter((x) => x !== it.id) })
      }} /><span>Jeden Satz einzeln einstellen</span></label>
      {kg && people.length > 0 && <details>
        <summary>Eigenes Gewicht je Athlet{own ? ` (${own})` : ''}</summary>
        <p className="hint">Leer lassen heißt: Gewicht von oben.</p>
        {people.map((a) => {
          const w = draft.weights[a.id]?.[it.id] ?? [], mine = data.sessions.filter((s) => s.athleteId === a.id), last = lastSets(mine, ex.id), more = suggest(mine, ex.id)
          const top = last?.reduce((b, s) => ((s.weight ?? 0) > (b.weight ?? 0) ? s : b))
          return (
            <div key={a.id} className="person"><span className="grow"><b>{a.name}</b>{top && <small>zuletzt {setText(top.reps, top.weight, 'kg')}{more ? `, Vorschlag ${num(Math.max(...more))} kg` : ''}</small>}</span>
              <span className="ws">{(split ? it.sets : [s0]).map((s, i) => <NumInput key={i} label={`${a.name} ${split ? `Satz ${i + 1} ` : ''}kg`} placeholder={s.weight === null ? 'frei' : String(s.weight).replace('.', ',')} value={w[i] ?? null}
                onChange={(n) => onWeight(a.id, it.sets.map((_, k) => (split ? (k === i ? n : w[k] ?? null) : n)))} />)}</span></div>
          )
        })}
      </details>}
      <input id={`note-${it.id}`} aria-label="Technikhinweis" maxLength={200} placeholder="Technikhinweis (optional)" value={it.note} onChange={(e) => onItem({ ...it, note: e.target.value })} />
    </section>
  )
}

function Picker({ onPick, onClose }: { onPick: (e: Exercise) => void; onClose: () => void }) {
  const { data } = useApp()
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState(false)
  const list = data.exercises.filter((e) => !e.archived && `${e.name} ${e.category}`.toLowerCase().includes(q.trim().toLowerCase()))
  if (creating) return <ExerciseForm onClose={() => setCreating(false)} />
  return (
    <Sheet title="Übung wählen" onClose={onClose}>
      <input id="ex-search" type="search" aria-label="Übung suchen" placeholder="Suchen" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="list">{list.map((e) => <button key={e.id} className="row" onClick={() => onPick(e)}><span className="grow"><b>{e.name}</b></span><small>{e.category}</small></button>)}</div>
      <button className="btn wide" onClick={() => setCreating(true)}><Icon name="plus" />Neue Übung anlegen</button>
    </Sheet>
  )
}
