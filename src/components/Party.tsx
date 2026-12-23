import { useEffect, type CSSProperties } from 'react'
import { Icon } from './ui'

export interface Cheer { title: string; text: string; id: number }
const COLORS = ['#ffffff', '#7db8f2', '#ffd24a', '#6fce93']

/** Glückwunsch mit Konfetti. Verschwindet von selbst und blockiert keine Eingabe. */
export function Party({ cheer, onDone }: { cheer: Cheer; onDone: () => void }) {
  useEffect(() => { navigator.vibrate?.([80, 60, 80, 60, 200]); const t = setTimeout(onDone, 4500); return () => clearTimeout(t) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="party">
      <div className="party-card" role="status"><Icon name="star" /><strong>{cheer.title}</strong><span>{cheer.text}</span></div>
      {Array.from({ length: 36 }, (_, i) => (
        <i key={i} aria-hidden="true" style={{ left: `${(i * 37) % 100}%`, background: COLORS[i % 4], animationDelay: `${(i % 9) * 70}ms`, '--x': `${((i * 53) % 120) - 60}px`, '--r': `${(i * 97) % 720}deg` } as CSSProperties} />
      ))}
    </div>
  )
}
