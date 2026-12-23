import { useEffect, useState } from 'react'
import { useApp } from '../lib/context'

/** Bild einer Übung. src: noch nicht gespeichertes Bild */
export function Picture({ id, src, alt }: { id: string; src?: string; alt: string }) {
  const { store } = useApp()
  const [data, setData] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (src) return
    let on = true
    store.image(id).then((d) => on && setData(d), () => on && setFailed(true))
    return () => { on = false }
  }, [id, src, store])
  const shown = src ?? data
  if (failed) return <p className="hint">Das Bild ist ohne Internet noch nicht da.</p>
  return shown ? <img className="pic" src={shown} alt={alt} /> : <div className="pic wait" />
}

/** Verkleinert ein Foto, damit es auch bei schlechtem Netz schnell lädt */
export async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const f = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f))
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
    for (const q of [0.75, 0.6, 0.4]) { const d = c.toDataURL('image/jpeg', q); if (d.length < 390000) return d }
    throw new Error('zu groß')
  } finally { URL.revokeObjectURL(url) }
}
