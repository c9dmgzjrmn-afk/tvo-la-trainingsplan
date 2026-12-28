import { useEffect, useRef, useState } from 'react'
import type { Plan, Session, SetResult } from '../types'
import { useApp } from '../lib/context'
import { daysAgo, num, setText, setsText, uid, weekday, when } from '../lib/format'
import { beaten, compliance, HARD, lastSets, personalSets, records, setsBefore, startSession, streak, suggest } from '../lib/stats'
import { HowTo } from '../components/HowTo'
import { Ranking } from '../components/Ranking'
import { Barbell } from '../components/Barbell'
import { Confirm, Head, Icon, Sheet, Stepper } from '../components/ui'
import { athletePlans, periodText } from '../lib/period'
import { daysText } from './Plans'

const ASKED = 'kraftraum-mitteilungen-gefragt'

export function TrainScreen({ openWorkout, openSettings }: { openWorkout: (id: string) => void; openSettings: () => void }) {
  const { data, putSession } = useApp()
  const me = data.athletes.find((a) => a.id === data.me)
  const open = data.sessions.find((s) => !s.finishedAt)
  const doneToday = (p: Plan) => data.sessions.some((s) => s.planId === p.id && s.finishedAt && daysAgo(s.startedAt) === 0)
  const today = weekday()
  const mine = athletePlans(data.plans, data.assignments, data.me ?? '')
  const current = mine.filter((x) => x.state === 'now').map((x) => x.plan), now = current.filter((p) => !p.home), home = current.filter((p) => p.home), soon = mine.filter((x) => x.state === 'later')
  const replaced = mine.some((x) => x.state === 'replaced')
  const due = now.filter((p) => p.days.includes(today) || !p.days.length), later = now.filter((p) => !due.includes(p))
  const weeks = streak(data.sessions)
  const start = (p: Plan) => {
    const s = startSession(uid(), p, data.assignments.find((a) => a.planId === p.id), data.exercises, data.me!, data.sessions)
    putSession(s); openWorkout(s.id)
  }
  const card = (p: Plan) => {
    const asg = data.assignments.find((a) => a.planId === p.id), until = mine.find((x) => x.plan === p)?.period.until ?? null
    return (
      <article key={p.id} className="plan">
        <div className="plan-main"><h2>{p.title}</h2><p>{doneToday(p) ? 'Heute schon erledigt' : p.home ? 'Ohne Geräte' : daysText(p.days)}{until ? `, ${periodText({ from: null, until })}` : ''}</p>
          {p.note && <p className="note">{p.note}</p>}
          <ul>{p.items.map((it) => { const e = data.exercises.find((x) => x.id === it.exerciseId); return e && <li key={it.id}><span>{e.name}<HowTo exercise={e} /></span><span>{setsText(personalSets(it, asg), e.unit)}</span></li> })}</ul></div>
        {!open && <button className={`btn wide ${due.includes(p) && !doneToday(p) ? 'primary' : ''}`} onClick={() => start(p)}>{doneToday(p) ? 'Noch einmal starten' : 'Training starten'}</button>}
      </article>
    )
  }
  return (
    <>
      <Head logo title={`Hallo ${me?.name ?? ''}`} action={<button className="ib" onClick={openSettings} aria-label="Einstellungen"><Icon name="gear" /></button>}>
        <p className="lead">{due.some((p) => p.days.length && !doneToday(p)) ? 'Heute steht Krafttraining an.' : 'Heute ist kein fester Trainingstag.'}</p>
        {weeks > 1 && <p className="streak"><Icon name="flame" /><strong>{weeks} Wochen in Folge</strong> trainiert</p>}
      </Head>
      <div className="body">
        {open && <article className="plan resume"><div className="plan-main"><h2>{open.planTitle}</h2><p>Begonnen {when(open.startedAt)}, {open.entries.flatMap((e) => e.sets).filter((x) => x.done).length} von {open.entries.flatMap((e) => e.sets).length} Sätzen eingetragen</p></div><button className="btn primary wide" onClick={() => openWorkout(open.id)}>Weiter trainieren</button></article>}
        {due.length > 0 && <><div className="title"><h2>Heute</h2></div>{due.map(card)}</>}
        {home.length > 0 && <><div className="title"><h2>Zuhause trainieren</h2></div><p className="hint">Du kannst nicht zum Training kommen? Dann mach stattdessen eins davon. Es zählt genauso.</p>
          <div className="list">{home.map((p) => <details key={p.id} className="home"><summary><span className="grow">{p.title.replace(/^Zuhause: /, '')}<small>{p.items.length} {p.items.length === 1 ? 'Übung' : 'Übungen'}{doneToday(p) ? ', heute schon erledigt' : ''}</small></span></summary>{card(p)}</details>)}</div></>}
        {later.length > 0 && <><div className="title"><h2>An anderen Tagen</h2></div>{later.map(card)}</>}
        {replaced && <p className="hint">Deine anderen Pläne machen in dieser Zeit Pause.</p>}
        {!current.length && <p className="empty">{soon.length ? 'Gerade gilt kein Plan für dich.' : 'Dein Trainer hat dir noch keinen Plan zugeteilt.'}</p>}
        <Notify onOpen={openSettings} />
        {soon.length > 0 && <><div className="title"><h2>Kommt später</h2></div><div className="list">{soon.map((x) => <div key={x.plan.id} className="row"><span className="grow"><b>{x.plan.title}</b><small>{periodText(x.period)}</small></span></div>)}</div></>}
        <Ranking />
      </div>
    </>
  )
}

/** Einmaliger Hinweis auf die Mitteilungen, bis er weggetippt oder befolgt wurde */
function Notify({ onOpen }: { onOpen: () => void }) {
  const { store } = useApp()
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (localStorage.getItem(ASKED)) return
    let on = true
    store.reminder().then((r) => { if (on) setShow(!r.value && (r.can === 'yes' || r.can === 'install')) }, () => {})
    return () => { on = false }
  }, [store])
  const hide = () => { localStorage.setItem(ASKED, '1'); setShow(false) }
  return show && <div className="more"><p><b>Mitteilungen aufs Handy</b>Erinnerung am Trainingstag und wer Monatssieger ist.</p><button className="btn small" onClick={() => { hide(); onOpen() }}>Einstellen</button><button className="btn small" onClick={hide}>Nein, danke</button></div>
}

export function WorkoutScreen({ session, back }: { session: Session; back: () => void }) {
  const { data, store, act, putSession, celebrate } = useApp()
  // Der eigene Stand zählt, damit ein Nachladen im Hintergrund nichts überschreibt
  const [s, setS] = useState(session)
  const [sel, setSel] = useState<[number, number] | null>(null)
  const [restEnd, setRestEnd] = useState<number | null>(null)
  const [finish, setFinish] = useState(false)
  const [discard, setDiscard] = useState(false)
  const put = (n: Session) => { setS(n); putSession(n) }
  const all = s.entries.flatMap((e, ei) => e.sets.map((x, si) => ({ x, ei, si })))
  const nextOpen = all.find((a) => !a.x.done)
  const cur: [number, number] | null = sel ?? (nextOpen ? [nextOpen.ei, nextOpen.si] : null)
  const done = all.filter((a) => a.x.done).length
  const now = useRef<HTMLDivElement>(null)
  const at = cur?.join()
  useEffect(() => { if (at !== '0,0') now.current?.scrollIntoView({ block: 'center' }) }, [at])
  const edit = (ei: number, si: number, c: Partial<SetResult>) =>
    put({ ...s, entries: s.entries.map((e, i) => (i === ei ? { ...e, sets: e.sets.map((x, k) => (k === si ? { ...x, ...c } : x)) } : e)) })
  const complete = (ei: number, si: number) => {
    const fresh = !s.entries[ei].sets[si].done
    // Frei gewähltes Gewicht gleich für die nächsten Sätze übernehmen
    const w = s.entries[ei].sets[si].weight
    put({ ...s, entries: s.entries.map((e, i) => (i !== ei ? e : { ...e, sets: e.sets.map((x, k) =>
      k === si ? { ...x, done: true } : k > si && !x.done && x.targetWeight === null ? { ...x, weight: w } : x) })) })
    setSel(null)
    const e = s.entries[ei], x = e.sets[si]
    const past = setsBefore(data.sessions, s, e.exerciseId)
    // Beim ersten Training mit einer Übung gibt es noch nichts zu schlagen
    const old = fresh && past.length > 0 && beaten(x, [...past, ...s.entries.filter((o) => o.exerciseId === e.exerciseId).flatMap((o) => o.sets).filter((o) => o !== x)], e.unit)
    if (old) celebrate('Neue Bestleistung!', `${e.name}: ${setText(x.reps, x.weight, e.unit)}, vorher ${setText(old.reps, old.weight, e.unit)}`)
    const rest = s.entries[ei].rest
    if (fresh && rest && done + 1 < all.length) setRestEnd(Date.now() + rest * 1000)
  }
  return (
    <>
      <Head title={s.planTitle} back={back} action={<button className="btn small on-head-btn" onClick={() => setFinish(true)}>Beenden</button>}>
        <div className="bar" role="progressbar" aria-valuenow={done} aria-valuemax={all.length} aria-label="Erledigte Sätze"><i style={{ width: `${(done / Math.max(1, all.length)) * 100}%` }} /></div>
        <p>{done} von {all.length} Sätzen</p>
      </Head>
      <div className="body workout">
        {s.entries.map((e, ei) => {
          const here = cur?.[0] === ei, before = lastSets(data.sessions, e.exerciseId, s.id)
          const more = e.unit === 'kg' ? suggest(data.sessions, e.exerciseId, s.id) : null, moreAt = (i: number) => more?.[i] ?? more?.at(-1) ?? 0
          // Nur anbieten, solange ein offener Satz darunter liegt
          const offer = here && more && e.sets.some((x, i) => !x.done && (x.weight ?? 0) < moreAt(i))
          const takeMore = () => put({ ...s, entries: s.entries.map((o, i) => (i !== ei ? o : { ...o, sets: o.sets.map((x, k) => (x.done ? x : { ...x, weight: Math.max(x.weight ?? 0, moreAt(k)) })) })) })
          const open = e.sets.flatMap((x, i) => (x.done ? [] : [moreAt(i)])), lo = Math.min(...open), hi = Math.max(...open)
          return (
            <section key={e.itemId} className={`ex ${here ? 'here' : ''}`}>
              <div className="ex-head"><h2>{e.name}</h2><HowTo exercise={data.exercises.find((x) => x.id === e.exerciseId)} /></div>
              {e.unit === 'kg' && e.hands && <p className="hands"><b>{e.hands === 'each' ? 'Gewicht pro Hantel' : 'Gewicht beider Hanteln zusammen'}</b></p>}
              {e.note && <p className="note">{e.note}</p>}
              {here && before && <p className="hint">Letztes Mal: {setsText(before, e.unit)}</p>}
              {offer && <div className="more"><p><b>Vorschlag: {lo === hi ? num(lo) : `${num(lo)} bis ${num(hi)}`} kg</b>Letztes Mal hast du alles geschafft. Probier 10 % mehr, wenn du dich fit fühlst.</p><button className="btn small" onClick={takeMore}>Übernehmen</button></div>}
              {e.sets.map((x, si) => {
                const target = setText(x.targetReps, x.targetWeight, e.unit)
                if (!here || cur![1] !== si) return (
                  <button key={si} className={`set ${x.done ? 'done' : ''}`} onClick={() => setSel([ei, si])}>
                    <span>Satz {si + 1}</span><span className="grow">{x.done ? <b>{setText(x.reps, x.weight, e.unit)}</b> : target}</span>
                    {x.done && (x.reps !== x.targetReps || (x.targetWeight !== null && x.weight !== x.targetWeight)) && <small>SOLL {target}</small>}
                    <span className="tick">{x.done && <><Icon name="check" /><span className="sr">erledigt</span></>}</span>
                  </button>
                )
                return (
                  <div key={si} className="now" ref={now}>
                    <div className="soll"><span>Satz {si + 1} von {e.sets.length}</span><strong>SOLL {target}</strong></div>
                    {e.unit === 'kg' && e.bar && (x.weight ?? 0) > 0 && <Barbell weight={x.weight!} bar={e.bar} />}
                    {e.unit === 'kg' && (e.bar || e.hands || x.targetWeight === null) && <p className="hint">{x.targetWeight === null && 'Kein Gewicht vorgegeben. '}{e.bar ? `Trag das Gesamtgewicht ein: Stange (${num(e.bar)} kg) und alle Scheiben zusammen.` : e.hands === 'each' ? 'Trag nur das Gewicht einer Hantel ein, nicht beide zusammen.' : e.hands ? `Zähl beide Hanteln zusammen.${x.weight ? ` Das sind ${num(x.weight / 2)} kg pro Hantel.` : ''}` : 'Trag ein, was du nimmst.'}</p>}
                    {e.unit === 'kg' && <Stepper label="Gewicht" unit="kg" step={2.5} value={x.weight ?? 0} onChange={(weight) => edit(ei, si, { weight })} />}
                    <Stepper label={e.unit === 'sec' ? 'Zeit' : 'Wiederholungen'} unit={e.unit === 'sec' ? 'Sek.' : 'Wdh.'} step={e.unit === 'sec' ? 5 : 1} integer value={x.reps} onChange={(reps) => edit(ei, si, { reps })} />
                    <button className="btn go wide" onClick={() => complete(ei, si)}><Icon name="check" />{x.done ? 'Übernehmen' : 'Satz fertig'}</button>
                    {x.done && <button className="btn wide" onClick={() => { edit(ei, si, { done: false }); setSel(null) }}>Doch nicht gemacht</button>}
                  </div>
                )
              })}
            </section>
          )
        })}
        <button className={`btn wide ${nextOpen ? '' : 'primary'}`} onClick={() => setFinish(true)}>Training beenden</button>
        <button className="btn wide danger-text" onClick={() => setDiscard(true)}>Training verwerfen</button>
      </div>
      {restEnd && <Rest key={restEnd} end={restEnd} onStop={() => setRestEnd(null)} onMore={() => setRestEnd(restEnd + 30000)} />}
      {finish && <FinishSheet s={s} open={all.length - done} onClose={() => setFinish(false)} onDone={(x) => {
        const n = { ...s, ...x, finishedAt: new Date().toISOString() }, others = data.sessions.filter((o) => o.id !== s.id)
        const weeks = streak([...others, n])
        put(n); back()
        if (weeks > 1 && weeks > streak(others)) celebrate(`${weeks} Wochen in Folge!`, 'Stark, dass du dranbleibst.')
      }} />}
      {discard && <Confirm title="Training verwerfen?" text="Alle Eingaben von diesem Training werden gelöscht." action="Verwerfen" onClose={() => setDiscard(false)} onYes={async () => { if (await act(() => store.deleteSession(s.id), 'Training verworfen.')) back() }} />}
    </>
  )
}

function Rest({ end, onStop, onMore }: { end: number; onStop: () => void; onMore: () => void }) {
  const [now, setNow] = useState(Date.now)
  const left = Math.ceil((end - now) / 1000)
  const over = left <= 0
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t) }, [])
  useEffect(() => { if (!over) return; navigator.vibrate?.([200, 100, 200]); const t = setTimeout(onStop, 6000); return () => clearTimeout(t) }, [over]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`rest ${over ? 'over' : ''}`} role="timer">
      <strong>{over ? 'Weiter geht’s' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</strong><span className="grow">{over ? '' : 'Pause'}</span>
      {!over && <button onClick={onMore}>+30 Sek.</button>}<button onClick={onStop}>{over ? 'OK' : 'Überspringen'}</button>
    </div>
  )
}

function FinishSheet({ s, open, onClose, onDone }: { s: Session; open: number; onClose: () => void; onDone: (x: { rpe: number | null; note: string }) => void }) {
  const [rpe, setRpe] = useState<number | null>(s.rpe)
  const [note, setNote] = useState(s.note)
  const done = compliance(s)
  const best = records(useApp().data.sessions, s)
  return (
    <Sheet title="Training beenden" onClose={onClose}>
      {best.length > 0 && <p className="best-line"><Icon name="star" />{best.length === 1 ? `Neue Bestleistung: ${best[0].name}` : `${best.length} neue Bestleistungen: ${best.map((b) => b.name).join(', ')}`}</p>}
      {open > 0 && <p>{num(open)} {open === 1 ? 'Satz ist' : 'Sätze sind'} noch offen und {open === 1 ? 'zählt' : 'zählen'} als ausgelassen.</p>}
      <div className="field">Wie anstrengend war es?<div className="rpe">{Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <button key={n} aria-pressed={rpe === n} onClick={() => setRpe(rpe === n ? null : n)}>{n}</button>)}</div><small>1 ist sehr leicht, 10 ist das absolute Maximum.</small></div>
      {done.total > 0 && done.met === done.total && s.entries.some((e) => e.unit === 'kg') && <p className="hint">{rpe === null ? `Alle Sätze geschafft! Bei weniger als ${HARD} schlägt dir die App nächstes Mal 10 % mehr Gewicht vor.` : rpe < HARD ? 'Alle Sätze geschafft! Nächstes Mal schlägt dir die App 10 % mehr Gewicht vor.' : 'Alle Sätze geschafft! Das war hart, darum bleibt das Gewicht nächstes Mal gleich.'}</p>}
      <label className="field">Notiz für den Trainer<textarea id="finish-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <button className="btn primary wide" onClick={() => onDone({ rpe, note: note.trim() })}>Speichern und beenden</button>
    </Sheet>
  )
}
