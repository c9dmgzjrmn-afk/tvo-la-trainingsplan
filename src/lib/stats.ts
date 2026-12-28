import { setText } from './format'
import type { Assignment, Entry, Exercise, Hands, Plan, Session, SetResult, Unit } from '../types'

export function setMet(s: SetResult): boolean {
  return s.done && s.reps >= s.targetReps && (s.targetWeight === null || (s.weight ?? 0) >= s.targetWeight)
}
/** Anteil der Sätze, die das SOLL erreicht haben */
export function compliance(s: Session): { met: number; total: number; pct: number } {
  const sets = s.entries.flatMap((e) => e.sets)
  const met = sets.filter(setMet).length
  return { met, total: sets.length, pct: sets.length ? Math.round((met / sets.length) * 100) : 0 }
}
export const volume = (entries: Entry[]) =>
  entries.filter((e) => e.unit === 'kg').flatMap((e) => e.sets).reduce((a, s) => a + (s.done ? s.reps * (s.weight ?? 0) : 0), 0)

/** Geschätztes Maximum nach Epley. Über 10 Wiederholungen zu ungenau. */
export function epley(weight: number, reps: number): number | null {
  if (reps < 1 || reps > 10 || weight <= 0) return null
  return reps === 1 ? weight : weight * (1 + reps / 30)
}

export type Metric = 'best' | 'max' | 'volume'
export const METRICS: Record<Unit, [Metric, string][]> = {
  kg: [['best', 'Bestes Gewicht'], ['max', 'Geschätztes Maximum'], ['volume', 'Bewegtes Gewicht']],
  bw: [['best', 'Beste Wiederholungen'], ['volume', 'Wiederholungen gesamt']],
  sec: [['best', 'Längste Zeit'], ['volume', 'Zeit gesamt']],
}
export interface Point { at: string; value: number; target: number | null }

function measure(sets: { reps: number; weight: number | null }[], unit: Unit, metric: Metric): number | null {
  if (!sets.length) return null
  if (unit !== 'kg') return metric === 'best' ? Math.max(...sets.map((s) => s.reps)) : sets.reduce((a, s) => a + s.reps, 0)
  if (metric === 'volume') return sets.reduce((a, s) => a + s.reps * (s.weight ?? 0), 0)
  if (metric === 'best') return Math.max(...sets.map((s) => s.weight ?? 0))
  const est = sets.map((s) => epley(s.weight ?? 0, s.reps)).filter((x) => x !== null)
  return est.length ? Math.round(Math.max(...est) * 2) / 2 : null
}

/** Verlauf einer Übung, älteste zuerst. sessions gehören zu einem Athleten. */
export function progress(sessions: Session[], exerciseId: string, unit: Unit, metric: Metric): Point[] {
  const out: Point[] = []
  for (const s of [...sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt))) {
    const sets = s.entries.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets)
    const value = measure(sets.filter((x) => x.done && x.reps > 0), unit, metric)
    if (value === null) continue
    const planned = sets.filter((x) => unit !== 'kg' || x.targetWeight !== null).map((x) => ({ reps: x.targetReps, weight: x.targetWeight }))
    out.push({ at: s.startedAt, value, target: measure(planned, unit, metric) })
  }
  return out
}

/** Die Sätze vom letzten Mal, für Hinweise wie "Letztes Mal 5 × 60 kg" */
export function lastSets(sessions: Session[], exerciseId: string, exclude?: string): SetResult[] | null {
  let best: { at: string; sets: SetResult[] } | null = null
  for (const s of sessions) {
    if (s.id === exclude || (best && s.startedAt <= best.at)) continue
    const sets = s.entries.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets).filter((x) => x.done)
    if (sets.length) best = { at: s.startedAt, sets }
  }
  return best?.sets ?? null
}

export function trainedExercises(sessions: Session[]): { id: string; name: string; unit: Unit; hands: Hands | null; count: number }[] {
  const m = new Map<string, { id: string; name: string; unit: Unit; hands: Hands | null; count: number }>()
  for (const s of [...sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt)))
    for (const e of s.entries) {
      if (!e.sets.some((x) => x.done)) continue
      const cur = m.get(e.exerciseId)
      if (cur) cur.count++
      else m.set(e.exerciseId, { id: e.exerciseId, name: e.name, unit: e.unit, hands: e.hands ?? null, count: 1 })
    }
  return [...m.values()].sort((a, b) => b.count - a.count)
}

/** Ohne SOLL-Gewicht startet jeder Satz mit dem Gewicht vom letzten Mal, beim ersten Mal mit der leeren Stange */
export function startSession(id: string, plan: Plan, a: Assignment | undefined, exercises: Exercise[], athleteId: string, sessions: Session[] = []): Session {
  return {
    id, athleteId, planId: plan.id, planTitle: plan.title, startedAt: new Date().toISOString(), finishedAt: null, rpe: null, note: '',
    entries: plan.items.flatMap((it) => {
      const ex = exercises.find((e) => e.id === it.exerciseId)
      if (!ex) return []
      const last = lastSets(sessions, ex.id)
      return [{
        itemId: it.id, exerciseId: ex.id, name: ex.name, unit: ex.unit, bar: ex.bar, hands: ex.hands, rest: it.rest, note: it.note,
        sets: it.sets.map((s, i) => {
          const w = ex.unit === 'kg' ? (a?.weights[it.id]?.[i] ?? s.weight) : null
          return { targetReps: s.reps, targetWeight: w, reps: s.reps, weight: w ?? (ex.unit === 'kg' ? (last?.[i] ?? last?.at(-1))?.weight ?? ex.bar : null), done: false }
        }),
      }]
    }),
  }
}

/** Scheiben je Seite für ein Gesamtgewicht. rest > 0: mit üblichen Scheiben nicht genau ladbar. */
export function plates(weight: number, bar: number): { plates: number[]; rest: number } {
  let side = Math.round(((weight - bar) / 2) * 100) / 100
  const out: number[] = []
  for (const p of [25, 20, 15, 10, 5, 2.5, 1.25]) while (side >= p - 1e-9) { out.push(p); side = Math.round((side - p) * 100) / 100 }
  return { plates: out, rest: Math.max(0, side) }
}

/** SOLL eines Athleten für eine Übung im Plan, mit eigenen Gewichten */
export function personalSets(item: Plan['items'][number], a: Assignment | undefined) {
  return item.sets.map((s, i) => ({ reps: s.reps, weight: a?.weights[item.id]?.[i] ?? s.weight }))
}

/** Rang eines Satzes: erst Gewicht, dann Wiederholungen */
const rank = (s: SetResult, unit: Unit) => (unit === 'kg' ? (s.weight ?? 0) * 10000 : 0) + s.reps
const doneSets = (s: Session, exerciseId: string) => s.entries.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets).filter((x) => x.done && x.reps > 0)
const top = (sets: SetResult[], unit: Unit) => (sets.length ? sets.reduce((b, x) => (rank(x, unit) > rank(b, unit) ? x : b)) : null)

/** Bester Satz bisher, wenn x ihn schlägt. Beim allerersten Mal gibt es nichts zu schlagen. */
export function beaten(x: SetResult, before: SetResult[], unit: Unit): SetResult | null {
  const best = top(before.filter((b) => b.done && b.reps > 0), unit)
  return best && x.reps > 0 && rank(x, unit) > rank(best, unit) ? best : null
}
/** Alle erledigten Sätze einer Übung vor diesem Training. sessions gehören zu einem Athleten. */
export const setsBefore = (sessions: Session[], s: Session, exerciseId: string) =>
  sessions.filter((o) => o.id !== s.id && o.athleteId === s.athleteId && o.startedAt < s.startedAt).flatMap((o) => doneSets(o, exerciseId))

export interface Best { id: string; name: string; text: string; before: string | null; at: string }
/** Neue Bestleistungen in einem Training */
export function records(sessions: Session[], s: Session): Best[] {
  return [...new Map(s.entries.map((e) => [e.exerciseId, e])).values()].flatMap((e) => {
    const x = top(doneSets(s, e.exerciseId), e.unit), old = x && beaten(x, setsBefore(sessions, s, e.exerciseId), e.unit)
    return x && old ? [{ id: e.exerciseId, name: e.name, text: setText(x.reps, x.weight, e.unit), before: setText(old.reps, old.weight, e.unit), at: s.startedAt }] : []
  })
}
/** Bester Satz je Übung, häufig trainierte zuerst */
export function bests(sessions: Session[]): Best[] {
  return trainedExercises(sessions).flatMap((e) => {
    const all = sessions.flatMap((s) => doneSets(s, e.id).map((x) => ({ x, at: s.startedAt }))).sort((a, b) => a.at.localeCompare(b.at))
    if (!all.length) return []
    const b = all.reduce((m, c) => (rank(c.x, e.unit) > rank(m.x, e.unit) ? c : m))
    return [{ id: e.id, name: e.name, text: setText(b.x.reps, b.x.weight, e.unit), before: null, at: b.at }]
  })
}

/** Wochen in Folge mit mindestens einem beendeten Training. Die laufende Woche darf noch offen sein. */
export function streak(sessions: Session[], now = new Date()): number {
  const monday = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7))
  const weeks = new Set(sessions.filter((s) => s.finishedAt).map((s) => monday(new Date(s.startedAt)).getTime()))
  const w = monday(now)
  let n = 0
  if (!weeks.has(w.getTime())) w.setDate(w.getDate() - 7)
  while (weeks.has(w.getTime())) { n++; w.setDate(w.getDate() - 7) }
  return n
}

/** Ab dieser Anstrengung gibt es keinen Vorschlag für mehr Gewicht */
export const HARD = 8
/** Alle Sätze geschafft und nicht zu anstrengend: dann darf es beim nächsten Mal mehr sein */
export function readyForMore(s: Session): boolean {
  const c = compliance(s)
  return s.rpe !== null && s.rpe < HARD && c.total > 0 && c.met === c.total
}
/** 10 % mehr, aufgerundet auf volle Kilo. Ganzzahlig gerechnet, damit 50 kg genau 55 kg ergeben. */
export const stepUp = (weight: number) => Math.ceil(Math.round(weight * 110) / 100)
/** Vorschlag je Satz nach dem letzten Training mit dieser Übung. sessions gehören zu einem Athleten. */
export function suggest(sessions: Session[], exerciseId: string, exclude?: string): number[] | null {
  const last = sessions.filter((s) => s.id !== exclude && s.finishedAt && doneSets(s, exerciseId).length).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0]
  if (!last || !readyForMore(last) || last.entries.some((e) => e.exerciseId === exerciseId && e.unit !== 'kg')) return null
  const w = doneSets(last, exerciseId).map((x) => (x.weight ? stepUp(x.weight) : 0))
  return w.some((x) => x > 0) ? w : null
}
