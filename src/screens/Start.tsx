import { useState } from 'react'
import type { Store } from '../types'
import { Logo } from '../components/Logo'
import { Seg } from '../components/ui'

export function Start({ store, needGroup, onDone }: { store: Store; needGroup: boolean; onDone: () => void }) {
  const [who, setWho] = useState<'athlete' | 'coach'>(needGroup ? 'coach' : 'athlete')
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [code, setCode] = useState('')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [group, setGroup] = useState('')
  const [how, setHow] = useState<'join' | 'found'>('join')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null)
    try {
      if (needGroup && how === 'join') await store.joinAsCoach(code, name.trim())
      else if (needGroup) await store.createGroup(group.trim())
      else if (who === 'athlete') await store.claim(code)
      else if (mode === 'login') await store.coachLogin(email, pw)
      else if (!(await store.coachSignup(email, pw))) { setMode('login'); setMsg('Fast fertig: Bestätige den Link in der E-Mail und melde dich dann hier an.'); return }
      onDone()
    } catch (err) { setMsg(err instanceof Error ? err.message : String(err)) } finally { setBusy(false) }
  }
  return (
    <div className="start">
      <div className="start-top"><Logo /><h1>LA Trainingsplan</h1></div>
      <form className="body" onSubmit={submit}>
        {needGroup && <Seg label="Gruppe" value={how} options={[['join', 'Ich habe einen Code'], ['found', 'Gruppe gründen']]} onChange={(h) => { setHow(h); setMsg(null) }} />}
        {needGroup && how === 'join' ? <>
          <label className="field">Trainer-Code<input id="coach-code" className="code-in" required autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={14} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} /><small>Den Code erzeugt der erste Trainer in den Einstellungen der App.</small></label>
          <label className="field">Dein Name<input id="coach-name" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
        </> : needGroup ? <label className="field">Wie heißt deine Gruppe?<input id="group-name" required maxLength={60} value={group} onChange={(e) => setGroup(e.target.value)} /></label> : <>
          <Seg label="Wer bist du" value={who} options={[['athlete', 'Athlet'], ['coach', 'Trainer']]} onChange={(w) => { setWho(w); setMsg(null) }} />
          {who === 'athlete' ? <label className="field">Dein Code<input id="access-code" className="code-in" required autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={14} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} /><small>Den Code bekommst du von deinem Trainer. Eine E-Mail-Adresse brauchst du nicht.</small></label> : <>
            <label className="field">E-Mail<input id="coach-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="field">Passwort<input id="coach-password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} /></label></>}
        </>}
        {msg && <p className="msg" role="alert">{msg}</p>}
        <button className="btn primary wide" disabled={busy}>{needGroup ? (how === 'join' ? 'Beitreten' : 'Gruppe anlegen') : who === 'athlete' || mode === 'login' ? 'Anmelden' : 'Trainer-Konto erstellen'}</button>
        {needGroup && <button type="button" className="btn wide" onClick={async () => { await store.signOut(); onDone() }}>Abmelden</button>}
        {who === 'coach' && !needGroup && <button type="button" className="btn wide" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>{mode === 'login' ? 'Erstes Mal hier? Konto erstellen' : 'Ich habe schon ein Konto'}</button>}
      </form>
    </div>
  )
}
