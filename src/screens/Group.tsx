import { useState } from 'react'
import type { Session } from '../types'
import { useApp } from '../lib/context'
import { daysAgo, when } from '../lib/format'
import { athletePlans, periodText } from '../lib/period'
import { compliance } from '../lib/stats'
import { Confirm, Head, Icon, Seg, Sheet } from '../components/ui'
import { Progress } from '../components/Progress'
import { SessionRow } from '../components/SessionView'

export const byDate = (a: Session, b: Session) => b.startedAt.localeCompare(a.startedAt)

export function GroupScreen({ openAthlete, openSession, openSettings }: { openAthlete: (id: string) => void; openSession: (id: string) => void; openSettings: () => void }) {
  const { data, store, act } = useApp()
  const [adding, setAdding] = useState(false)
  const sessions = [...data.sessions].sort(byDate)
  const week = sessions.filter((s) => daysAgo(s.startedAt) < 7)
  const active = new Set(week.map((s) => s.athleteId)).size
  return (
    <>
      <Head logo title={data.group.name} action={<button className="ib" onClick={openSettings} aria-label="Einstellungen"><Icon name="gear" /></button>}>
        <p className="lead"><strong>{active} von {data.athletes.length}</strong> haben in den letzten 7 Tagen trainiert</p>
      </Head>
      <div className="body">
        <div className="title"><h2>Athleten</h2><button className="btn small" onClick={() => setAdding(true)}><Icon name="plus" />Athlet</button></div>
        {!data.athletes.length && <p className="empty">Lege deine Athleten an. Jeder bekommt einen eigenen Code für sein Handy.</p>}
        <div className="list">
          {data.athletes.map((a) => {
            const own = sessions.filter((s) => s.athleteId === a.id), last = own[0]
            const weeks = [3, 2, 1, 0].map((w) => own.filter((s) => Math.floor(daysAgo(s.startedAt) / 7) === w).length)
            return (
              <button key={a.id} className="row" onClick={() => openAthlete(a.id)}>
                <span className="grow"><b>{a.name}</b><small>{last ? `${last.planTitle}, ${when(last.startedAt)}` : a.connected ? 'noch kein Training' : 'noch nicht angemeldet'}</small></span>
                {last && !last.finishedAt ? <span className="live">trainiert</span> : last && (
                  <span className="weeks" role="img" aria-label={`Trainings in den letzten vier Wochen: ${weeks.join(', ')}`}>{weeks.map((n, i) => <i key={i} style={{ height: 4 + Math.min(n, 4) * 7 }} className={n ? '' : 'zero'} />)}</span>
                )}
                <Icon name="next" />
              </button>
            )
          })}
        </div>
        {sessions.length > 0 && <p className="hint">Balken: Trainings pro Woche, die letzten vier Wochen</p>}
        {sessions.length > 0 && <><div className="title"><h2>Letzte Trainings</h2></div>
          <div className="list">{sessions.slice(0, 8).map((s) => <SessionRow key={s.id} s={s} name={data.athletes.find((a) => a.id === s.athleteId)?.name ?? ''} onClick={() => openSession(s.id)} />)}</div>
          <p className="hint">Prozent: Anteil der Sätze, die das SOLL erreicht haben</p></>}
      </div>
      {adding && <NameSheet title="Neuer Athlet" hint="Vorname oder Spitzname genügt." action="Anlegen" onClose={() => setAdding(false)}
        onSave={(n) => act(() => store.addAthlete(n), `${n} ist angelegt. Den Code findest du im Profil.`)} />}
    </>
  )
}

export function NameSheet({ title, hint, value = '', action, onSave, onClose }: { title: string; hint: string; value?: string; action: string; onSave: (n: string) => Promise<boolean>; onClose: () => void }) {
  const [name, setName] = useState(value)
  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={async (e) => { e.preventDefault(); if (name.trim() && (await onSave(name.trim()))) onClose() }}>
        <label className="field">Name<input id="person-name" autoFocus required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /><small>{hint}</small></label>
        <button className="btn primary wide">{action}</button>
      </form>
    </Sheet>
  )
}

type AthleteTab = 'progress' | 'plans' | 'sessions' | 'access'
// damit man nach dem Bearbeiten eines Plans wieder am selben Reiter landet
let lastTab: { id: string; tab: AthleteTab } | null = null
const STATE = { now: 'Gilt jetzt', later: 'Kommt später', replaced: 'Pausiert, weil ein anderer Plan ihn gerade ersetzt', past: 'Beendet' }

export function AthleteScreen({ id, back, openSession, openPlan }: { id: string; back: () => void; openPlan: (id: string | null) => void; openSession: (id: string) => void }) {
  const { data, store, act, toast } = useApp()
  const [tab, setTabState] = useState<AthleteTab>(lastTab?.id === id ? lastTab.tab : 'progress')
  const setTab = (t: AthleteTab) => { lastTab = { id, tab: t }; setTabState(t) }
  const [ask, setAsk] = useState<'delete' | 'reset' | 'rename' | null>(null)
  const a = data.athletes.find((x) => x.id === id)
  if (!a) return <Head title="Nicht gefunden" back={back} />
  const own = data.sessions.filter((s) => s.athleteId === id).sort(byDate), done = own.filter((s) => s.finishedAt)
  const month = done.filter((s) => daysAgo(s.startedAt) < 28)
  const pct = month.length ? Math.round(month.reduce((x, s) => x + compliance(s).pct, 0) / month.length) : null
  const code = a.code ? `${a.code.slice(0, 5)} ${a.code.slice(5)}` : ''
  const copy = async () => {
    try { await navigator.clipboard.writeText(`Dein Zugang zur App LA Trainingsplan:\n${location.origin + location.pathname}\nCode: ${code}`); toast('Einladung kopiert. Füge sie in eine Nachricht ein.') } catch { toast('Kopieren ging nicht. Bitte schreib den Code ab.') }
  }
  return (
    <>
      <Head title={a.name} back={back}>
        <dl className="facts on-head">
          <div><dt>Trainings in 4 Wochen</dt><dd>{month.length}</dd></div>
          <div><dt>Sätze nach SOLL</dt><dd>{pct === null ? 'offen' : `${pct} %`}</dd></div>
          <div><dt>Zuletzt</dt><dd>{own[0] ? when(own[0].startedAt) : 'noch nie'}</dd></div>
        </dl>
      </Head>
      <div className="body">
        <Seg label="Ansicht" value={tab} onChange={setTab} options={[['progress', 'Entwicklung'], ['plans', 'Pläne'], ['sessions', 'Trainings'], ['access', 'Zugang']]} />
        {tab === 'progress' && <Progress sessions={own} />}
        {tab === 'plans' && <>
          {(['now', 'later', 'replaced', 'past'] as const).map((st) => {
            const list = athletePlans(data.plans, data.assignments, id).filter((x) => x.state === st)
            return list.length > 0 && <section key={st}><h3>{STATE[st]}</h3><div className="list spaced">{list.map((x) => (
              <button key={x.plan.id} className="row" onClick={() => openPlan(x.plan.id)}><span className="grow"><b>{x.plan.title}</b><small>{periodText(x.period)}</small></span><Icon name="next" /></button>))}</div></section>
          })}
          {!data.assignments.some((x) => x.athleteId === id) && <p className="empty">{a.name} hat noch keinen Plan.</p>}
          <button className="btn primary wide" onClick={() => openPlan(null)}><Icon name="plus" />Neuer Plan nur für {a.name}</button>
        </>}
        {tab === 'sessions' && (own.length ? <div className="list">{own.map((s) => <SessionRow key={s.id} s={s} onClick={() => openSession(s.id)} />)}</div> : <p className="empty">Noch kein Training eingetragen.</p>)}
        {tab === 'access' && <>
          <div className="code"><small>Code für {a.name}</small><strong>{code}</strong><small>{a.connected ? 'Ein Handy ist verbunden. Gibt jemand den Code auf einem anderen Handy ein, wird das alte getrennt.' : 'Noch kein Handy verbunden.'}</small></div>
          <button className="btn primary wide" onClick={copy}>Einladung kopieren</button>
          <button className="btn wide" onClick={() => setAsk('rename')}>Namen ändern</button>
          <button className="btn wide" onClick={() => setAsk('reset')}>Neuen Code erzeugen</button>
          <button className="btn wide danger-text" onClick={() => setAsk('delete')}>Athlet löschen</button>
        </>}
      </div>
      {ask === 'rename' && <NameSheet title="Namen ändern" hint="Vorname oder Spitzname genügt." value={a.name} action="Speichern" onClose={() => setAsk(null)} onSave={(n) => act(() => store.renameAthlete(id, n))} />}
      {ask === 'reset' && <Confirm title="Neuen Code erzeugen?" text="Der alte Code gilt dann nicht mehr und das verbundene Handy wird abgemeldet. Alle Trainings bleiben erhalten." action="Neuer Code" onClose={() => setAsk(null)} onYes={() => void act(() => store.resetCode(id), 'Neuer Code ist aktiv.')} />}
      {ask === 'delete' && <Confirm title={`${a.name} löschen?`} text={`Alle ${own.length} Trainings und Zuteilungen werden endgültig gelöscht.`} action="Endgültig löschen" onClose={() => setAsk(null)}
        onYes={async () => { if (await act(() => store.deleteAthlete(id), `${a.name} ist gelöscht.`)) back() }} />}
    </>
  )
}
