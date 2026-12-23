import { useState } from 'react'
import type { Exercise } from '../types'
import { videoUrl } from '../lib/format'
import { Picture } from './Picture'
import { Icon, Sheet } from './ui'

/** Knopf, der Hinweise und Videos einer Übung öffnet. Ohne Inhalt unsichtbar. */
export function HowTo({ exercise: e }: { exercise?: Exercise }) {
  const [open, setOpen] = useState(false)
  const videos = e?.videos.map(videoUrl).filter((v) => v) ?? []
  if (!e || (!e.cues && !videos.length && !e.images.length)) return null
  return (
    <>
      <button className="btn small how" onClick={() => setOpen(true)} aria-label={`Info zu ${e.name} ansehen`}><Icon name={videos.length ? 'play' : 'plan'} />Info</button>
      {open && <Sheet title={e.name} onClose={() => setOpen(false)}>
        {e.images.map((id, i) => <Picture key={id} id={id} alt={`Ausführung ${e.name}${e.images.length > 1 ? `, Bild ${i + 1}` : ''}`} />)}
        {e.cues && <ul className="cues">{e.cues.split('\n').filter((l) => l.trim()).map((l, i) => <li key={i}>{l}</li>)}</ul>}
        {videos.map((v, i) => <a key={i} className="btn primary wide" href={v!} target="_blank" rel="noopener noreferrer"><Icon name="play" />{videos.length > 1 ? `Video ${i + 1}` : 'Video'} ansehen ({new URL(v!).hostname.replace(/^(www|m)\./, '')})</a>)}
        <button className="btn wide" onClick={() => setOpen(false)}>Schließen</button>
      </Sheet>}
    </>
  )
}
