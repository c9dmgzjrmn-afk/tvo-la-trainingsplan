import { useState } from 'react'
import type { Exercise, Unit } from '../types'
import { useApp } from '../lib/context'
import { withBarLine, withHandsLine, withoutBarLine, withoutHandsLine } from '../lib/bar'
import { num, uid, videoUrl } from '../lib/format'
import { Picture, shrink } from '../components/Picture'
import { Head, Icon, NumInput, Seg, Sheet } from '../components/ui'

const MAX_PICTURES = 4
/** übliche Freihantelstange der Gruppe */
const NEW_BAR = 7.5
const UNITS: Record<Unit, string> = { kg: 'Gewicht', bw: 'Nur Wdh.', sec: 'Zeit' }

export function ExerciseForm({ exercise, onClose, onSaved }: { exercise?: Exercise; onClose: () => void; onSaved?: (id: string) => void }) {
  const { data, store, act, toast } = useApp()
  const [e, setE] = useState<Exercise>(exercise ? { ...exercise, cues: withoutHandsLine(exercise.bar ? withoutBarLine(exercise.cues) : exercise.cues) } : { id: uid(), name: '', category: data.exercises[0]?.category ?? 'Beine', unit: 'kg', bar: null, hands: null, archived: false, cues: '', videos: [], images: [] })
  const [added, setAdded] = useState<Record<string, string>>({})
  const [bad, setBad] = useState(false)
  const addPictures = async (files: File[]) => {
    try {
      const fresh = Object.fromEntries(await Promise.all(files.slice(0, MAX_PICTURES - e.images.length).map(async (f) => [uid(), await shrink(f)])))
      setAdded((a) => ({ ...a, ...fresh }))
      setE((x) => ({ ...x, images: [...x.images, ...Object.keys(fresh)] }))
    } catch { toast('Dieses Bild konnte nicht gelesen werden.') }
  }
  const save = async (x: Exercise, msg: string) => {
    if (x.unit === 'kg' && x.bar === 0) return toast('Trag noch ein, was die Stange wiegt.')
    const videos = x.videos.map(videoUrl).filter((v) => v !== '')
    if (videos.includes(null)) return setBad(true)
    const bar = x.unit === 'kg' ? x.bar : null, hands = x.unit === 'kg' && bar === null ? x.hands : null
    if (await act(() => store.saveExercise({ ...x, cues: withHandsLine(withBarLine(x.cues, bar), hands), videos: videos.filter((v) => v !== null), name: x.name.trim(), category: x.category.trim(), bar, hands }, added), msg)) { onSaved?.(x.id); onClose() }
  }
  return (
    <Sheet title={exercise ? 'Übung bearbeiten' : 'Neue Übung'} onClose={onClose}>
      <form onSubmit={(ev) => { ev.preventDefault(); if (e.name.trim() && e.category.trim()) void save(e, 'Übung gespeichert.') }}>
        <label className="field">Name<input id="ex-name" required maxLength={60} value={e.name} onChange={(ev) => setE({ ...e, name: ev.target.value })} /></label>
        <label className="field">Bereich<input id="ex-cat" required maxLength={40} list="cats" value={e.category} onChange={(ev) => setE({ ...e, category: ev.target.value })} /></label>
        <datalist id="cats">{[...new Set(data.exercises.map((x) => x.category))].map((c) => <option key={c} value={c} />)}</datalist>
        <div className="field">Was wird eingetragen?<Seg label="Was wird eingetragen" value={e.unit} onChange={(unit) => setE({ ...e, unit })} options={(['kg', 'bw', 'sec'] as Unit[]).map((u) => [u, UNITS[u]])} /></div>
        {e.unit === 'kg' && <div><label className="switch"><input id="ex-bar" type="checkbox" checked={e.bar !== null} onChange={(ev) => setE({ ...e, bar: ev.target.checked ? NEW_BAR : null })} /><span>Mit Scheiben auf einer Stange</span></label>
          {e.bar !== null && <label className="field">Gewicht der Stange (kg)<NumInput id="ex-bar-kg" label="Gewicht der Stange in kg" value={e.bar || null} onChange={(n) => setE({ ...e, bar: n ?? 0 })} /><small>Eingetragen wird immer das Gesamtgewicht mit Stange. Die App rechnet aus, welche Scheiben auf jede Seite kommen.</small></label>}
          {e.bar === null && <label className="switch"><input id="ex-hands" type="checkbox" checked={e.hands !== null} onChange={(ev) => setE({ ...e, hands: ev.target.checked ? 'each' : null })} /><span>Mit zwei Kurzhanteln</span></label>}
          {e.bar === null && e.hands && <div className="field"><Seg label="Gewicht der Kurzhanteln" value={e.hands} onChange={(hands) => setE({ ...e, hands })} options={[['each', 'Pro Hantel'], ['both', 'Beide zusammen']]} /><small>So steht es auch bei den Athleten. Wenn du es umstellst, rechnet die App bisherige Einträge um.</small></div>}</div>}
        <label className="field">Infotext zur Übung<textarea id="ex-cues" rows={4} maxLength={2000} placeholder="Ein Hinweis pro Zeile" value={e.cues} onChange={(ev) => setE({ ...e, cues: ev.target.value })} /></label>
        <div className="field">Bilder
          {e.images.length > 0 && <div className="pics">{e.images.map((id, i) => <div key={id}><Picture id={id} src={added[id]} alt={`Bild ${i + 1}`} /><button type="button" className="btn small" onClick={() => setE({ ...e, images: e.images.filter((x) => x !== id) })} aria-label={`Bild ${i + 1} entfernen`}><Icon name="trash" />Entfernen</button></div>)}</div>}
          {e.images.length < MAX_PICTURES && <label className="btn file"><Icon name="plus" />Bild hinzufügen<input id="ex-image" type="file" accept="image/*" multiple onChange={(ev) => { const f = [...(ev.target.files ?? [])]; ev.target.value = ''; void addPictures(f) }} /></label>}
          <small>Nur eure Trainer und Athleten sehen die Bilder.</small></div>
        <div className="field">Videos
          {(e.videos.length ? e.videos : ['']).map((v, i) => <input key={i} id={`ex-video-${i}`} type="text" inputMode="url" autoCapitalize="none" aria-label={`Link zu Video ${i + 1}`} placeholder="Link einfügen, z. B. von YouTube" value={v}
            onChange={(ev) => { setBad(false); setE({ ...e, videos: (e.videos.length ? e.videos : ['']).map((x, k) => (k === i ? ev.target.value : x)) }) }} />)}
          {e.videos.length > 0 && e.videos.length < 5 && <button type="button" className="btn small" onClick={() => setE({ ...e, videos: [...e.videos, ''] })}><Icon name="plus" />Weiteres Video</button>}
          {bad ? <p className="msg" role="alert">Das ist kein gültiger Link. Kopiere ihn am besten direkt aus dem Browser oder der Video-App.</p> : <small>Zum Entfernen das Feld leeren.</small>}</div>
        <button className="btn primary wide">Speichern</button>
        {exercise && <button type="button" className="btn wide" onClick={() => void save({ ...e, archived: !e.archived }, e.archived ? 'Übung ist wieder da.' : 'Übung ist ausgeblendet. Alte Ergebnisse bleiben.')}>{e.archived ? 'Wieder einblenden' : 'Ausblenden'}</button>}
      </form>
    </Sheet>
  )
}

export function ExercisesScreen() {
  const { data } = useApp()
  const [edit, setEdit] = useState<Exercise | 'new' | null>(null)
  const [hidden, setHidden] = useState(false)
  const list = data.exercises.filter((e) => hidden || !e.archived)
  const cats = [...new Set(list.map((e) => e.category))]
  return (
    <>
      <Head title="Übungen" action={<button className="btn small on-head-btn" onClick={() => setEdit('new')}><Icon name="plus" />Übung</button>} />
      <div className="body">
        {cats.map((c) => <section key={c}><div className="title"><h2>{c}</h2></div><div className="list">
          {list.filter((e) => e.category === c).map((e) => (
            <button key={e.id} className="row" onClick={() => setEdit(e)}><span className="grow"><b className={e.archived ? 'muted' : ''}>{e.name}</b></span><small>{e.images.length ? 'Bild, ' : ''}{e.videos.length ? 'Video, ' : ''}{e.bar ? `Stange ${num(e.bar)} kg` : e.unit === 'kg' && e.hands ? (e.hands === 'each' ? 'Pro Hantel' : 'Beide Hanteln') : UNITS[e.unit]}</small><Icon name="next" /></button>
          ))}</div></section>)}
        {data.exercises.some((e) => e.archived) && <button className="btn wide" onClick={() => setHidden(!hidden)}>{hidden ? 'Ausgeblendete verbergen' : 'Ausgeblendete zeigen'}</button>}
      </div>
      {edit && <ExerciseForm exercise={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  )
}
