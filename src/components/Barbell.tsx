import { num } from '../lib/format'
import { plates } from '../lib/stats'

// Farben und Größenverhältnisse wie bei Wettkampfscheiben
const LOOK: Record<number, { fill: string; h: number; w: number; ink: string }> = {
  25: { fill: '#D3222A', h: 104, w: 17, ink: '#fff' }, 20: { fill: '#1D56A5', h: 104, w: 15, ink: '#fff' },
  15: { fill: '#F2C21B', h: 92, w: 13, ink: '#1b1717' }, 10: { fill: '#23834A', h: 76, w: 12, ink: '#fff' },
  5: { fill: '#F6F3EF', h: 56, w: 11, ink: '#1b1717' }, 2.5: { fill: '#D3222A', h: 44, w: 9, ink: '#fff' }, 1.25: { fill: '#8d8a88', h: 36, w: 7, ink: '#fff' },
}

/** Zeigt, welche Scheiben auf jede Seite kommen. weight: Gesamtgewicht mit Stange */
export function Barbell({ weight, bar }: { weight: number; bar: number }) {
  const { plates: side, rest } = plates(weight, bar)
  let x = 92
  const right = side.map((p) => { const l = LOOK[p]; const r = { p, x, ...l }; x += l.w + 1.5; return r })
  const text = weight < bar ? `Die Stange allein wiegt schon ${num(bar)} kg` : weight === bar ? `Nur die Stange, ${num(bar)} kg` : (side.length ? `Je Seite ${side.map(num).join(' + ')} kg` : 'Dafür gibt es keine passenden Scheiben') + (side.length && rest ? `, es fehlen ${num(rest * 2)} kg` : '')
  return (
    <figure className="barbell">
      <svg viewBox="-170 -58 340 116" role="img" aria-label={text}>
        <rect x="-86" y="-2.5" width="172" height="5" fill="#d9d5d1" />
        <rect x="-86" y="-2.5" width="172" height="1.6" fill="#fff" />
        {[1, -1].map((s) => (
          <g key={s} transform={`scale(${s} 1)`}>
            <rect x="86" y="-4.5" width="80" height="9" rx="1.5" fill="#bdb8b4" /><rect x="86" y="-4.5" width="80" height="3" rx="1.5" fill="#eeeae7" />
            <rect x="85" y="-9" width="5" height="18" rx="1.5" fill="#a5a09c" />
            {right.map((r, i) => (
              <g key={i}>
                <rect x={r.x} y={-r.h / 2} width={r.w} height={r.h} rx="3" fill={r.fill} />
                <rect x={r.x + r.w - 3} y={-r.h / 2} width="3" height={r.h} rx="1.5" fill="#000" opacity=".22" />
                <rect x={r.x + 1} y={-r.h / 2 + 2} width="1.8" height={r.h - 4} rx=".9" fill="#fff" opacity=".35" />
              </g>
            ))}
          </g>
        ))}
      </svg>
      <figcaption>{text}</figcaption>
    </figure>
  )
}
