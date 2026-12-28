import type { Data, Hands, PlanItem, SetResult } from '../types'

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

// Bei Kurzhanteln steht ebenfalls im Infotext, was gemeint ist: das Gewicht pro Hantel oder beide zusammen
export const HANDS: Record<Hands, string> = { each: 'Gewicht pro Hantel eintragen', both: 'Gewicht beider Hanteln zusammen eintragen' }
const HANDS_LINE = /^Gewicht(?: beider Hanteln zusammen|[^\n]*? (pro|je) (?:Kurz)?hantel)\b[^\n]*\n?/im

/** "je Hantel" ist der Text vor dem 28.12.2026. Seitdem zählt beim Schrägbankdrücken das Gesamtgewicht. */
export function handsOf(name: string, cues: string): Hands | null {
  const line = HANDS_LINE.exec(cues)
  if (!line) return null
  const word = line[1]?.toLowerCase()
  return word === 'pro' || (word === 'je' && !/schrägbank/i.test(name)) ? 'each' : 'both'
}
export const withoutHandsLine = (cues: string) => cues.replace(HANDS_LINE, '')
export const withHandsLine = (cues: string, hands: Hands | null) =>
  (hands === null ? cues : `${HANDS[hands]}\n${withoutHandsLine(cues)}`).trim()

/**
 * Bringt alle Gewichte beim Laden auf das, was heute bei der Übung eingetragen wird. Die Datenbank bleibt unverändert.
 * Stange: Vom 23. bis 28.12.2026 wurden nur die Scheiben eingetragen. Solche Trainings erkennt man an bar === true,
 * Pläne am fehlenden total.
 * Kurzhanteln: hands sagt, wie ein Wert gemeint war. Ohne Angabe gilt er pro Hantel.
 * Mehrfaches Anwenden ändert nichts.
 */
export function toTotals(d: Data): Data {
  const exercises = d.exercises.map((e) => {
    // Steht der Hantel-Hinweis im Infotext und keine Stange, sind es Kurzhanteln, auch wenn der Merker für die Stange gesetzt ist
    const line = handsOf(e.name, e.cues), bar = line && !LINE.test(e.cues) ? null : barWeight(e.bar, e.cues), hands = bar === null ? line : null
    return { ...e, bar, hands, cues: withHandsLine(e.cues, hands) }
  })
  const byId = new Map(exercises.map((e) => [e.id, e]))
  const convert = (exerciseId: string, withoutBar: boolean, was: Hands | null | undefined) => {
    const ex = byId.get(exerciseId), plus = withoutBar ? (ex?.bar ?? 0) : 0
    const times = !ex?.hands || (was ?? 'each') === ex.hands ? 1 : ex.hands === 'both' ? 2 : 0.5
    return (w: number | null) => (w === null ? null : (w + plus) * times)
  }
  const ofItem = (i: PlanItem) => convert(i.exerciseId, !i.total, i.hands)
  const items = new Map(d.plans.flatMap((p) => p.items.map((i) => [`${p.id} ${i.id}`, ofItem(i)] as const)))
  return {
    ...d, exercises,
    plans: d.plans.map((p) => ({ ...p, items: p.items.map((i) => ({
      ...i, total: true, hands: byId.get(i.exerciseId)?.hands ?? i.hands, sets: i.sets.map((s) => ({ ...s, weight: ofItem(i)(s.weight) })),
    })) })),
    assignments: d.assignments.map((a) => ({ ...a, weights: Object.fromEntries(Object.entries(a.weights).map(([item, w]) =>
      [item, w.map((x) => (items.get(`${a.planId} ${item}`) ?? ((y) => y))(x ?? null))])) })),
    sessions: d.sessions.map((s) => ({ ...s, entries: s.entries.map((e) => {
      const old = (e.bar as unknown) === true, w = convert(e.exerciseId, old, e.hands), ex = byId.get(e.exerciseId)
      return { ...e, bar: (old ? ex?.bar : e.bar) || null, hands: ex?.hands ?? e.hands, sets: e.sets.map((x): SetResult => ({ ...x, weight: w(x.weight), targetWeight: w(x.targetWeight) })) }
    }) })),
  }
}
