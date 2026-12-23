import { useEffect, useRef, useState, type ReactNode } from 'react'
import { num, parseNum } from '../lib/format'
import { Logo } from './Logo'

const PATHS: Record<string, string> = {
  group: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6.5 9a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8',
  plan: 'M8 5h12M8 12h12M8 19h12M4 5h.01M4 12h.01M4 19h.01',
  bar: 'M2 12h20M6 6v12M9 8v8M18 6v12M15 8v8',
  chart: 'M4 4v16h16M8 15l4-5 3 3 5-7',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  play: 'M7 4.5v15l12-7.5L7 4.5Z',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8L12 3.5Z',
  flame: 'M12 3c1 3.5 5.5 5.5 5.5 10.5a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2.2-4.6.3 1.6 1 2.4 1.8 2.6C10.300 8.500 10.500 5.500 12 3Z',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM8 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
}
export const Icon = ({ name }: { name: string }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
)

export function Head({ title, sub, back, logo, action, children }: { title: string; sub?: string; back?: () => void; logo?: boolean; action?: ReactNode; children?: ReactNode }) {
  return (
    <header className="head">
      <div className="head-row">
        {back && <button className="ib" onClick={back} aria-label="Zurück"><Icon name="back" /></button>}
        {logo && <Logo />}
        <div className="grow"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
        {action}
      </div>
      {children}
    </header>
  )
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="sheet" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="sheet-in"><h2>{title}</h2>{children}</div>
    </dialog>
  )
}

export function Confirm({ title, text, action, onYes, onClose }: { title: string; text: string; action: string; onYes: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p>{text}</p>
      <div className="two"><button className="btn" onClick={onClose}>Abbrechen</button><button className="btn danger" onClick={() => { onYes(); onClose() }}>{action}</button></div>
    </Sheet>
  )
}

/** Zahlenfeld mit deutschem Komma. Leer = null */
export function NumInput({ value, onChange, label, placeholder, integer, id }: { value: number | null; onChange: (n: number | null) => void; label: string; placeholder?: string; integer?: boolean; id?: string }) {
  const [text, setText] = useState<string | null>(null)
  return (
    <input id={id} className="num" type="text" inputMode={integer ? 'numeric' : 'decimal'} aria-label={label} placeholder={placeholder}
      value={text ?? (value === null ? '' : num(value).replace('.', ''))}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setText(e.target.value)
        const n = parseNum(e.target.value)
        if (n !== null || !e.target.value.trim()) onChange(n !== null && integer ? Math.round(n) : n)
      }}
      onBlur={() => setText(null)} />
  )
}

export function Stepper({ value, step, onChange, label, unit, integer }: { value: number; step: number; onChange: (n: number) => void; label: string; unit: string; integer?: boolean }) {
  return (
    <div className="stepper">
      <button onClick={() => onChange(Math.max(0, value - step))} aria-label={`${label} weniger`}><Icon name="minus" /></button>
      <label><NumInput value={value} integer={integer} label={label} onChange={(n) => onChange(n ?? 0)} /><span>{unit}</span></label>
      <button onClick={() => onChange(value + step)} aria-label={`${label} mehr`}><Icon name="plus" /></button>
    </div>
  )
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([k, t]) => <button key={k} type="button" aria-pressed={k === value} onClick={() => onChange(k)}>{t}</button>)}
    </div>
  )
}
