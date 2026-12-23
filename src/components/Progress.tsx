import { useEffect, useRef, useState } from 'react'
import type { Session } from '../types'
import { num, shortDate } from '../lib/format'
import { bests, METRICS, progress, trainedExercises, type Metric, type Point } from '../lib/stats'
import { Icon, Seg } from './ui'

/** Entwicklung einer Übung: IST als Linie, SOLL gestrichelt */
export function Progress({ sessions }: { sessions: Session[] }) {
  const list = trainedExercises(sessions)
  const [exId, setEx] = useState<string>()
  const [metricSel, setMetric] = useState<Metric>('best')
  const ex = list.find((e) => e.id === exId) ?? list[0]
  if (!ex) return <p className="empty">Nach dem ersten Training erscheint hier die Entwicklung.</p>
  // Ohne Stangengewicht wäre ein geschätztes Maximum zu niedrig
  const metrics = METRICS[ex.unit].filter(([m]) => m !== 'max' || !ex.bar)
  const metric = metrics.some(([m]) => m === metricSel) ? metricSel : 'best'
  const pts = progress(sessions, ex.id, ex.unit, metric)
  const unit = ex.unit === 'kg' ? 'kg' : ex.unit === 'sec' ? 'Sek.' : 'Wdh.'
  const last = pts.at(-1), diff = last ? last.value - pts[0].value : 0
  return (
    <div className="progress">
      <div className="chips scroll" role="group" aria-label="Übung">
        {list.map((e) => <button key={e.id} aria-pressed={e.id === ex.id} onClick={() => setEx(e.id)}>{e.name}</button>)}
      </div>
      <Seg label="Kennzahl" value={metric} options={metrics.map(([m, t]) => [m, t])} onChange={setMetric} />
      {last ? (
        <>
          <div className="figure"><strong>{num(last.value)} {unit}</strong>
            <span>{pts.length > 1 ? `${diff > 0 ? '+' : diff < 0 ? '−' : '±'}${num(Math.abs(diff))} ${unit} seit ${shortDate(pts[0].at)}` : 'erster Eintrag'}</span></div>
          <Chart pts={pts} unit={unit} />
          <div className="legend"><span><i className="l-ist" />IST</span><span><i className="l-soll" />SOLL</span></div>
          {ex.bar && <p className="hint">Nur die Scheiben, ohne die Stange.</p>}
          {metric === 'max' && <p className="hint">Rechenwert nach Epley aus dem besten Satz mit höchstens 10 Wiederholungen. Kein getestetes Maximum.</p>}
          <details><summary>Werte als Tabelle</summary>
            <table><thead><tr><th>Datum</th><th>SOLL</th><th>IST</th></tr></thead>
              <tbody>{[...pts].reverse().map((p) => <tr key={p.at}><td>{shortDate(p.at)}</td><td>{p.target === null ? 'frei' : num(p.target)}</td><td>{num(p.value)} {unit}</td></tr>)}</tbody></table>
          </details>
        </>
      ) : <p className="empty">Für diese Kennzahl gibt es noch keine Werte. Sie braucht Sätze mit höchstens 10 Wiederholungen.</p>}
      <section className="bests"><h3><Icon name="star" />Bestleistungen</h3>
        <ul>{bests(sessions).map((b) => <li key={b.id}><span>{b.name}</span><span><b>{b.text}</b> <small>{shortDate(b.at)}</small></span></li>)}</ul></section>
    </div>
  )
}

function Chart({ pts, unit }: { pts: Point[]; unit: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(340)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])
  const H = 210, L = 44, R = 14, T = 14, B = 28
  const vals = pts.flatMap((p) => (p.target === null ? [p.value] : [p.value, p.target]))
  let lo = Math.min(...vals), hi = Math.max(...vals)
  const raw = Math.max((hi - lo) / 3, hi * 0.03, 0.5), mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!
  lo = Math.max(0, Math.floor(lo / step - 0.01) * step); hi = Math.ceil(hi / step + 0.01) * step
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step)
  const t0 = Date.parse(pts[0].at), t1 = Date.parse(pts.at(-1)!.at)
  const x = (p: Point) => (t1 === t0 ? (L + w - R) / 2 : L + 6 + ((Date.parse(p.at) - t0) / (t1 - t0)) * (w - L - R - 12))
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  const line = (get: (p: Point) => number | null) => {
    let d = '', pen = false
    for (const p of pts) { const v = get(p); if (v === null) { pen = false; continue } d += `${pen ? 'L' : 'M'}${x(p).toFixed(1)} ${y(v).toFixed(1)}`; pen = true }
    return d
  }
  const move = (cx: number) => {
    const px = cx - box.current!.getBoundingClientRect().left
    setHover(pts.reduce((b, p, i) => (Math.abs(x(p) - px) < Math.abs(x(pts[b]) - px) ? i : b), 0))
  }
  const h = hover === null ? null : pts[hover]
  const show = [...new Set([0, Math.floor((pts.length - 1) / 2), pts.length - 1])]
  return (
    <div className="chart" ref={box}>
      <svg width={w} height={H} role="img" aria-label={`Verlauf von ${num(pts[0].value)} auf ${num(pts.at(-1)!.value)} ${unit}`} tabIndex={0}
        onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}
        onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); setHover(Math.min(pts.length - 1, Math.max(0, (hover ?? (d > 0 ? -1 : pts.length)) + d))) } }}>
        {ticks.map((t) => <g key={t}><line className="grid" x1={L} x2={w - R} y1={y(t)} y2={y(t)} /><text x={L - 8} y={y(t) + 4} textAnchor="end">{num(t)}</text></g>)}
        {show.map((i, k) => <text key={i} x={x(pts[i])} y={H - 6} textAnchor={show.length === 1 ? 'middle' : k === 0 ? 'start' : k === show.length - 1 ? 'end' : 'middle'}>{shortDate(pts[i].at)}</text>)}
        {h && <line className="cross" x1={x(h)} x2={x(h)} y1={T} y2={H - B} />}
        <path className="soll" d={line((p) => p.target)} />
        <path className="ist" d={line((p) => p.value)} />
        {pts.map((p, i) => (i === pts.length - 1 || i === hover || pts.length < 4) && <circle key={i} className="dot" cx={x(p)} cy={y(p.value)} r="5" />)}
      </svg>
      {h && <div className="tip" style={{ left: Math.min(Math.max(x(h), 66), w - 66) }}><b>{num(h.value)} {unit}</b>{h.target !== null && <span>SOLL {num(h.target)} {unit}</span>}<span>{shortDate(h.at)}</span></div>}
    </div>
  )
}
