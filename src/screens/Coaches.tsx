import { useState } from 'react'
import type { Coach } from '../types'
import { useApp } from '../lib/context'
import { Confirm, Icon } from '../components/ui'
import { NameSheet } from './Group'

/** Trainerliste in den Einstellungen: einladen, sich umbenennen, Zugang entziehen */
export function Coaches() {
  const { data, store, act, toast } = useApp()
  const [code, setCode] = useState<string | null>(null)
  const [rename, setRename] = useState(false)
  const [remove, setRemove] = useState<Coach | null>(null)
  const me = data.coaches.find((c) => c.me)
  const pretty = code && `${code.slice(0, 5)} ${code.slice(5)}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Einladung als Trainer in der App LA Trainingsplan:\n${location.origin + location.pathname}\n1. „Trainer“ wählen und ein Konto erstellen\n2. Trainer-Code eingeben: ${pretty}`)
      toast('Einladung kopiert. Füge sie in eine Nachricht ein.')
    } catch { toast('Kopieren ging nicht. Bitte schreib den Code ab.') }
  }
  return (
    <section>
      <div className="title"><h2>Trainer</h2></div>
      <div className="list spaced">{data.coaches.map((c) => (
        <div key={c.id} className="row"><span className="grow"><b>{c.name}</b><small>{[c.me && 'das bist du', c.founder && 'hat die Gruppe gegründet'].filter(Boolean).join(', ')}</small></span>
          {c.me && <button className="btn small" onClick={() => setRename(true)}>Umbenennen</button>}
          {me?.founder && !c.me && <button className="ib" onClick={() => setRemove(c)} aria-label={`${c.name} entfernen`}><Icon name="trash" /></button>}</div>
      ))}</div>
      <p className="hint after">Alle Trainer sehen und bearbeiten dieselben Athleten und Pläne.</p>
      {code ? <><div className="code"><small>Trainer-Code</small><strong>{pretty}</strong><small>Gilt einmal und 7 Tage lang. Gib ihn nur an den neuen Trainer weiter: Damit sieht man die Daten aller Athleten.</small></div>
        <button className="btn primary wide after" onClick={copy}>Einladung kopieren</button></>
        : <button className="btn wide" onClick={() => void act(async () => setCode(await store.inviteCoach()))}><Icon name="plus" />Trainer einladen</button>}
      {rename && me && <NameSheet title="Dein Name" hint="So sehen dich die anderen Trainer." value={me.name} action="Speichern" onClose={() => setRename(false)} onSave={(n) => act(() => store.renameCoach(n))} />}
      {remove && <Confirm title={`${remove.name} entfernen?`} text="Der Zugang wird sofort entzogen. Athleten, Pläne und Trainings bleiben erhalten." action="Entfernen" onClose={() => setRemove(null)} onYes={() => void act(() => store.removeCoach(remove.id), `${remove.name} hat keinen Zugang mehr.`)} />}
    </section>
  )
}
