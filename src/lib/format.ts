import type { SetSpec, Unit } from '../types'

export const uid = () => crypto.randomUUID()
export const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
/** 1 = Montag … 7 = Sonntag */
export const weekday = (d = new Date()) => d.getDay() || 7

export const num = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 })
export function parseNum(s: string): number | null {
  const n = Number(s.trim().replace(',', '.'))
  return s.trim() && Number.isFinite(n) && n >= 0 && n < 10000 ? n : null
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
export const daysAgo = (iso: string, now = new Date()) => Math.round((startOfDay(now) - startOfDay(new Date(iso))) / 86400000)
export function when(iso: string): string {
  const n = daysAgo(iso)
  if (n <= 0) return 'heute'
  if (n === 1) return 'gestern'
  if (n < 7) return `vor ${n} Tagen`
  return shortDate(iso)
}
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' })
export const longDate = (iso: string) => new Date(iso).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })
export const minutes = (a: string, b: string) => Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 60000))

export const repUnit = (u: Unit) => (u === 'sec' ? 'Sek.' : 'Wdh.')
export function setText(reps: number, weight: number | null, unit: Unit): string {
  if (unit === 'sec') return `${num(reps)} Sek.`
  if (unit === 'bw' || weight === null) return `${num(reps)} Wdh.`
  return `${num(reps)} × ${num(weight)} kg`
}
export const isUniform = (sets: SetSpec[]) => sets.every((s) => s.reps === sets[0].reps && s.weight === sets[0].weight)
export function setsText(sets: SetSpec[], unit: Unit): string {
  if (!sets.length) return ''
  if (isUniform(sets)) {
    const s = sets[0]
    if (unit === 'kg' && s.weight !== null) return `${sets.length} × ${num(s.reps)} mit ${num(s.weight)} kg`
    return `${sets.length} × ${num(s.reps)} ${repUnit(unit)}`
  }
  if (unit === 'kg') return sets.map((s) => (s.weight === null ? num(s.reps) : `${num(s.reps)}×${num(s.weight)}`)).join(', ') + ' kg'
  return `${sets.map((s) => num(s.reps)).join('/')} ${repUnit(unit)}`
}
export const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase()

/** Prüft einen Videolink. '' = leer, null = ungültig. Nur https, damit kein Skript als Link durchrutscht. */
export function videoUrl(text: string): string | null {
  const t = text.trim()
  if (!t) return ''
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t.replace(/^http:/i, 'https:') : `https://${t}`)
    return u.protocol === 'https:' && u.hostname.includes('.') ? u.href : null
  } catch { return null }
}
