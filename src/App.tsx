import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Data, Session, Status } from './types'
import { Ctx, useApp as useCtx, type AppCtx } from './lib/context'
import { demo, store as demoStore } from './lib/demoStore'
import { isConfigured, store as liveStore } from './lib/supabaseStore'
import { watchUpdates } from './lib/update'
import { Coaches } from './screens/Coaches'
import { ReminderSettings } from './screens/Reminder'
import { Party, type Cheer } from './components/Party'
import { Head, Icon } from './components/ui'
import { Progress } from './components/Progress'
import { SessionRow, SessionView } from './components/SessionView'
import { AthleteScreen, byDate, GroupScreen } from './screens/Group'
import { ExercisesScreen } from './screens/Exercises'
import { PlanEditor, PlansScreen } from './screens/Plans'
import { TrainScreen, WorkoutScreen } from './screens/Train'
import { Start } from './screens/Start'

const DEMO = import.meta.env.VITE_DEMO === '1' || !isConfigured
const store = DEMO ? demoStore : liveStore

type View = { v: 'athlete' | 'session' | 'workout'; id: string } | { v: 'plan'; id: string | null; copyOf?: string; forAthlete?: string } | { v: 'settings' }

/** Stapel geöffneter Seiten. Die Zurück-Taste von Android schließt die oberste. */
function useViews() {
  const [stack, setStack] = useState<View[]>([])
  useEffect(() => {
    if (DEMO) return
    const pop = () => setStack((s) => s.slice(0, -1))
    addEventListener('popstate', pop)
    return () => removeEventListener('popstate', pop)
  }, [])
  useEffect(() => { scrollTo(0, 0) }, [stack])
  return {
    view: stack.at(-1),
    open: useCallback((v: View) => { if (!DEMO) history.pushState(null, ''); setStack((s) => [...s, v]) }, []),
    back: useCallback(() => { if (DEMO) setStack((s) => s.slice(0, -1)); else history.back() }, []),
    clear: useCallback(() => setStack([]), []),
  }
}

export default function App() {
  const [status, setStatus] = useState<Status | null>(null)
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [cheer, setCheer] = useState<Cheer | null>(null)
  const [fresh, setFresh] = useState(false)
  useEffect(() => watchUpdates(() => setFresh(true)), [])
  const seq = useRef(0), timer = useRef(0)

  const toast = useCallback((m: string) => { setMsg(m); clearTimeout(timer.current); timer.current = window.setTimeout(() => setMsg(null), 3500) }, [])
  const load = useCallback(async () => {
    const n = ++seq.current
    try { const d = await store.load(); if (n === seq.current) { setData(d); setError(null) } } catch (e) {
      if (n !== seq.current) return
      if (e instanceof Error && e.message === 'getrennt') { setData(null); setStatus('signedout') } else setError(e instanceof Error ? e.message : String(e))
    }
  }, [])
  const check = useCallback(async () => {
    try { const s = await store.status(); setStatus(s); setError(null); if (s === 'ready') await load() } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }, [load])
  useEffect(() => { void check() }, [check])
  useEffect(() => {
    if (status !== 'ready') return
    let t = 0
    const off = store.subscribe(() => { clearTimeout(t); t = window.setTimeout(() => void load(), DEMO ? 0 : 300) })
    return () => { clearTimeout(t); off() }
  }, [status, load])

  const ctx = useMemo<AppCtx | null>(() => data && ({
    data, store, toast, celebrate: (title, text) => setCheer({ title, text, id: Date.now() }),
    act: async (fn, done) => {
      try { await fn(); await load(); if (done) toast(done); return true } catch (e) { toast(e instanceof Error ? e.message : String(e)); return false }
    },
    putSession: (s: Session) => {
      setData((d) => d && { ...d, sessions: [...d.sessions.filter((x) => x.id !== s.id), s] })
      void store.saveSession(s)
    },
  }), [data, load, toast])

  let page
  if (error && !data) page = <div className="center"><p>{error}</p><button className="btn primary" onClick={() => void check()}>Nochmal versuchen</button></div>
  else if (status && status !== 'ready') page = <Start store={store} needGroup={status === 'nogroup'} onDone={() => void check()} />
  else if (!ctx) page = <div className="center"><p>Lädt …</p></div>
  else page = <Ctx.Provider value={ctx}><Main key={`${ctx.data.role}${ctx.data.me}`} ctx={ctx} onSignedOut={() => { setData(null); setStatus('signedout') }} /></Ctx.Provider>
  return (
    <>
      {DEMO && data && <DemoBar data={data} />}
      {page}
      {cheer && <Party key={cheer.id} cheer={cheer} onDone={() => setCheer(null)} />}
      {fresh && <div className="toast update" role="status"><span>Es gibt eine neue Version.</span><button onClick={() => location.reload()}>Neu laden</button></div>}
      {msg && <div className="toast" role="status">{msg}</div>}
    </>
  )
}

function DemoBar({ data }: { data: Data }) {
  return (
    <div className="demo"><label htmlFor="demo-view">Ansicht als</label>
      <select id="demo-view" value={data.me ?? ''} onChange={(e) => void demo.view(e.target.value || null)}>
        <option value="">Trainer</option>{demo.people().map((a) => <option key={a.id} value={a.id}>Athlet: {a.name}</option>)}
      </select><button onClick={() => void demo.reset()}>Zurücksetzen</button></div>
  )
}

type Tab = 'group' | 'plans' | 'exercises' | 'train' | 'history' | 'progress'
const COACH: [Tab, string, string][] = [['group', 'Gruppe', 'group'], ['plans', 'Pläne', 'plan'], ['exercises', 'Übungen', 'bar']]
const ATHLETE: [Tab, string, string][] = [['train', 'Training', 'bar'], ['history', 'Verlauf', 'clock'], ['progress', 'Entwicklung', 'chart']]

function Main({ ctx, onSignedOut }: { ctx: AppCtx; onSignedOut: () => void }) {
  const { data } = ctx
  const coach = data.role === 'coach'
  const tabs = coach ? COACH : ATHLETE
  const [tab, setTab] = useState<Tab>(tabs[0][0])
  const { view, open, back } = useViews()
  const openSession = (id: string) => open({ v: 'session', id })
  const settings = () => open({ v: 'settings' })
  const session = view && 'id' in view ? data.sessions.find((s) => s.id === view.id) : undefined

  let page
  if (view?.v === 'athlete') page = <AthleteScreen id={view.id} back={back} openSession={openSession} openPlan={(p) => open({ v: 'plan', id: p, forAthlete: p ? undefined : view.id })} />
  else if (view?.v === 'plan') page = <PlanEditor id={view.id} copyOf={view.copyOf} forAthlete={view.forAthlete} back={back} />
  else if (view?.v === 'settings') page = <Settings back={back} onSignedOut={onSignedOut} />
  else if (view?.v === 'workout' && session) page = <WorkoutScreen key={session.id} session={session} back={back} />
  else if (view?.v === 'session' && session) page = <><Head title={session.planTitle} sub={coach ? data.athletes.find((a) => a.id === session.athleteId)?.name : undefined} back={back} /><div className="body"><SessionView s={session} sessions={data.sessions} /></div></>
  else if (view) page = <><Head title="Nicht mehr vorhanden" back={back} /><div className="body"><p className="empty">Dieses Training gibt es nicht mehr.</p></div></>
  else if (tab === 'group') page = <GroupScreen openAthlete={(id) => open({ v: 'athlete', id })} openSession={openSession} openSettings={settings} />
  else if (tab === 'plans') page = <PlansScreen open={(id, copyOf) => open({ v: 'plan', id, copyOf })} />
  else if (tab === 'exercises') page = <ExercisesScreen />
  else if (tab === 'train') page = <TrainScreen openWorkout={(id) => open({ v: 'workout', id })} openSettings={settings} />
  else if (tab === 'history') {
    const own = data.sessions.filter((s) => s.finishedAt).sort(byDate)
    page = <><Head title="Verlauf" sub={`${own.length} ${own.length === 1 ? 'Training' : 'Trainings'}`} /><div className="body">{own.length ? <div className="list">{own.map((s) => <SessionRow key={s.id} s={s} onClick={() => openSession(s.id)} />)}</div> : <p className="empty">Hier sammeln sich deine Trainings.</p>}</div></>
  } else page = <><Head title="Entwicklung" /><div className="body"><Progress sessions={data.sessions} /></div></>

  return (
    <div className={`app ${view ? '' : 'tabs'}`}>
      <main>{page}</main>
      {!view && <nav>{tabs.map(([k, label, icon]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => { setTab(k); scrollTo(0, 0) }}><Icon name={icon} />{label}</button>)}</nav>}
    </div>
  )
}

function Settings({ back, onSignedOut }: { back: () => void; onSignedOut: () => void }) {
  const { data, toast } = useCtx()
  const pending = store.pending()
  const out = async () => {
    try { await store.signOut(); back(); onSignedOut() } catch (e) { toast(e instanceof Error ? e.message : String(e)) }
  }
  return (
    <><Head title="Einstellungen" back={back} />
      <div className="body">
        <p>{data.role === 'coach' ? `Du bist Trainer der Gruppe ${data.group.name}.` : `Du trainierst in der Gruppe ${data.group.name}. Dein Trainer sieht deine Trainings, die anderen Athleten sehen nur in der Monatswertung, wie oft du trainiert hast.`}</p>
        {data.role === 'coach' && data.coaches.length > 0 && <Coaches />}
        <ReminderSettings />
        <p>{pending ? `${pending} ${pending === 1 ? 'Training wartet' : 'Trainings warten'} auf Internet und wird dann übertragen.` : 'Alles ist übertragen.'}</p>
        {DEMO ? <p className="hint">In der Demo gibt es keine Anmeldung.</p> : <button className="btn wide" onClick={() => void out()}>Abmelden</button>}
        <p className="hint">Version vom {new Date(__BUILT__).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}</p>
      </div></>
  )
}
