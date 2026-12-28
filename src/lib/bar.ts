import type { Data, SetResult } from '../types'

// Gewichte sind immer Gesamtgewichte mit Stange. Was die Stange wiegt, steht im Infotext der Übung
// ("Stange: 7,5 kg"), damit Trainer und Athleten es an einer Stelle sehen und ändern können.
const LINE = /^Stange: *(\d+(?:[.,]\d+)?) *kg *\n?/m
const FALLBACK = 20

/** raw: Merker aus der Datenbank, gesetzt = Übung mit Stange */
export function barWeight(raw: number | boolean | null | undefined, cues: string): number | null {
  if (!raw) return null
  const line = LINE.exec(cues)
  return line ? Number(line[1].replace(',', '.')) : typeof raw === 'number' ? raw : FALLBACK
}
export const withoutBarLine = (cues: string) => cues.replace(LINE, '')
export const withBarLine = (cues: string, bar: number | null) =>
  (bar === null ? cues : `Stange: ${String(bar).replace('.', ',')} kg\n${withoutBarLine(cues)}`).trim()

/**
 * Vom 23. bis 28.12.2026 wurden nur die Scheiben eingetragen. Diese alten Werte werden beim Laden auf
 * Gesamtgewicht gebracht: Trainings erkennt man an bar === true, Pläne am fehlenden total.
 * Mehrfaches Anwenden ändert nichts.
 */
export function toTotals(d: Data): Data {
  const exercises = d.exercises.map((e) => ({ ...e, bar: barWeight(e.bar, e.cues) }))
  const bars = new Map(exercises.map((e) => [e.id, e.bar ?? 0]))
  const plus = (w: number | null, bar: number) => (w === null ? null : w + bar)
  const old = new Map(d.plans.flatMap((p) => p.items.filter((i) => !i.total).map((i) => [`${p.id} ${i.id}`, bars.get(i.exerciseId) ?? 0] as const)))
  return {
    ...d, exercises,
    plans: d.plans.map((p) => ({ ...p, items: p.items.map((i) => {
      const bar = old.get(`${p.id} ${i.id}`)
      return bar === undefined ? i : { ...i, total: true, sets: i.sets.map((s) => ({ ...s, weight: plus(s.weight, bar) })) }
    }) })),
    assignments: d.assignments.map((a) => ({ ...a, weights: Object.fromEntries(Object.entries(a.weights).map(([item, w]) => [item, w.map((x) => plus(x ?? null, old.get(`${a.planId} ${item}`) ?? 0))])) })),
    sessions: d.sessions.map((s) => ({ ...s, entries: s.entries.map((e) => {
      if ((e.bar as unknown) !== true) return { ...e, bar: e.bar || null }
      const bar = bars.get(e.exerciseId) ?? 0
      return { ...e, bar: bar || null, sets: e.sets.map((x): SetResult => ({ ...x, weight: plus(x.weight, bar), targetWeight: plus(x.targetWeight, bar) })) }
    }) })),
  }
}
