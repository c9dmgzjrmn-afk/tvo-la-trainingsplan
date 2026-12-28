import type { Assignment, Athlete, Data, Exercise, Plan, Reminder, Session, Store, Team, Unit } from '../types'
import { HANDS, toTotals } from './bar'
import { uid } from './format'
import { isoDay } from './period'
import { startSession } from './stats'

// Beispieldaten zum Ausprobieren. Alles bleibt in diesem Browser.
const KEY = 'kraftraum-demo-1'
const EX: [string, string, string, Unit, number | null][] = [
  ['knie', 'Kniebeuge', 'Beine', 'kg', 20], ['front', 'Frontkniebeuge', 'Beine', 'kg', 20], ['wade', 'Wadenheben', 'Beine', 'kg', null],
  ['kreuz', 'Kreuzheben', 'Hüfte und Rücken', 'kg', 20], ['hip', 'Hip Thrust', 'Hüfte und Rücken', 'kg', 20], ['nordic', 'Nordic Curls', 'Hüfte und Rücken', 'bw', null],
  ['bank', 'Bankdrücken', 'Oberkörper', 'kg', 10], ['ruder', 'Langhantelrudern', 'Oberkörper', 'kg', 7.5], ['klimm', 'Klimmzüge', 'Oberkörper', 'bw', null],
  ['umsetz', 'Umsetzen', 'Schnellkraft', 'kg', 7.5], ['kasten', 'Kastensprünge', 'Schnellkraft', 'bw', null], ['plank', 'Unterarmstütz', 'Rumpf', 'sec', null],
  ['seit', 'Seitheben', 'Oberkörper', 'kg', null], ['schraeg', 'Schrägbankdrücken mit Kurzhanteln', 'Oberkörper', 'kg', null],
]
const PEOPLE: [string, string, number][] = [['mia', 'Mia', 1], ['ben', 'Ben', 1.35], ['lea', 'Lea', 0.85], ['noah', 'Noah', 1.2], ['emma', 'Emma', 0.95]]
const r25 = (x: number) => Math.round(x / 2.5) * 2.5
const same = (n: number, reps: number, weight: number | null) => Array.from({ length: n }, () => ({ reps, weight }))

const HELP: Record<string, { cues: string; videos: string[] }> = {
  knie: { cues: 'Stange: 20 kg\nFüße etwa schulterbreit, Zehen leicht nach außen\nBauch anspannen, Rücken bleibt gerade\nKnie zeigen in Richtung der Zehen\nFersen bleiben am Boden', videos: ['https://www.youtube.com/results?search_query=kniebeuge+langhantel+technik'] },
  hip: { cues: 'Stange: 20 kg\nSchulterblätter auf der Bankkante ablegen\nOben Po anspannen, nicht ins Hohlkreuz gehen', videos: [] },
  seit: { cues: HANDS.each, videos: [] }, schraeg: { cues: HANDS.both, videos: [] },
}
const help = (id: string) => HELP[id] ?? { cues: '', videos: [] }

const open = { starts: null, ends: null, exclusive: false, teams: [] as string[], home: false }
const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return isoDay(d) }
const winter = () => ({ starts: inDays(-77), ends: inDays(70), exclusive: false, teams: ['t1', 't2'], home: false })
const seedRehab = (): { plan: Plan; asg: Assignment } => ({
  plan: { id: 'p3', title: 'Aufbau nach Verletzung', note: 'Nur schmerzfrei trainieren. Bei Schmerzen abbrechen und melden.', days: [], active: true, starts: inDays(-2), ends: inDays(26), exclusive: true, teams: [], home: false, items: [
    { id: 'k1', exerciseId: 'wade', sets: same(3, 15, 20), rest: 60, note: 'Langsam und kontrolliert' },
    { id: 'k2', exerciseId: 'hip', sets: same(3, 12, 30), rest: 90, note: '' },
    { id: 'k3', exerciseId: 'plank', sets: same(3, 30, null), rest: 60, note: '' }] },
  asg: { planId: 'p3', athleteId: 'lea', weights: {}, starts: null, ends: null },
})

const demoCoaches = () => [{ id: 'c1', name: 'Trainer 1', me: true, founder: true }, { id: 'c2', name: 'Trainer 2', me: false, founder: false }]

const demoTeams = (): Team[] => [{ id: 't1', name: 'U18+ Mädels', members: ['mia', 'lea', 'emma'] }, { id: 't2', name: 'U18+ Jungs', members: ['ben', 'noah'] }]

/** Workout ohne Geräte als Alternative */
function addHome(d: Data) {
  const ex: [string, string, Unit, number][] = [['h1', 'Kniebeugen ohne Gewicht', 'bw', 15], ['h2', 'Hüftbrücke', 'bw', 15], ['h3', 'Liegestütze', 'bw', 10], ['h4', 'Wandsitz', 'sec', 30]]
  d.exercises.push(...ex.map(([id, name, unit]) => ({ id, name, category: 'Zuhause', unit, bar: null, hands: null, archived: false, images: [], cues: '', videos: [] })))
  d.plans.push({ id: 'p4', title: 'Zuhause: Ganzkörper', note: 'Ohne Geräte. Vorher 5 Minuten aufwärmen.', days: [], active: true, ...open, teams: ['t1', 't2'], home: true, items: ex.map(([id, , , n]) => ({ id: `i-${id}`, exerciseId: id, sets: same(3, n, null), rest: 60, note: '' })) })
  d.assignments.push(...d.athletes.map((a) => ({ planId: 'p4', athleteId: a.id, weights: {}, starts: null, ends: null })))
}

function seed(): Data {
  const exercises: Exercise[] = EX.map(([id, name, category, unit, bar]) => ({ id, name, category, unit, bar, hands: null, archived: false, images: [], ...help(id) }))
  const athletes: Athlete[] = PEOPLE.map(([id, name], i) => ({ id, name, code: ['K7MPX4WQ2N', 'R3HTB9YCUD', 'W8FNE5JKAV', 'P2XGS6MDHR', 'T9CVQ4BZ7E'][i], connected: i < 4 }))
  const today = new Date().getDay() || 7
  const other = ((today + 2) % 7) + 1
  const plans: Plan[] = [
    { id: 'p1', title: 'Maximalkraft Beine', note: 'Vorher 10 Minuten einlaufen und mobilisieren.', days: [today], active: true, ...winter(), items: [
      { id: 'i1', exerciseId: 'knie', sets: same(4, 5, 60), rest: 150, note: 'Tief gehen, Rücken gerade' },
      { id: 'i2', exerciseId: 'hip', sets: same(3, 8, 70), rest: 120, note: '' },
      { id: 'i3', exerciseId: 'nordic', sets: same(3, 6, null), rest: 90, note: 'Langsam ablassen' },
      { id: 'i4', exerciseId: 'plank', sets: same(3, 45, null), rest: 60, note: '' }] },
    { id: 'p2', title: 'Schnellkraft und Oberkörper', note: '', days: [other], active: true, ...open, items: [
      { id: 'j1', exerciseId: 'umsetz', sets: [{ reps: 5, weight: 35 }, { reps: 4, weight: 40 }, { reps: 3, weight: 42.5 }, { reps: 2, weight: 45 }], rest: 150, note: 'Explosiv aus der Hüfte' },
      { id: 'j2', exerciseId: 'bank', sets: same(4, 6, 40), rest: 120, note: '' },
      { id: 'j3', exerciseId: 'klimm', sets: same(3, 5, null), rest: 120, note: '' }] },
  ]
  const assignments = PEOPLE.flatMap(([id, , f]) => plans.map((p) => ({
    planId: p.id, athleteId: id,
    weights: Object.fromEntries(p.items.filter((it) => it.sets[0].weight !== null).map((it) => [it.id, it.sets.map((s) => r25(s.weight! * f))])), starts: null, ends: null,
  })))
  const rehab = seedRehab()
  const sessions: Session[] = []
  PEOPLE.slice(0, 4).forEach(([id, , f], pi) => {
    for (let w = 9; w >= 0; w--) plans.forEach((plan, k) => {
      if ((w * 3 + pi * 5 + k) % 7 === 0 && w !== 0) return // ab und zu fehlt jemand
      const ago = w * 7 + (k ? 3 : 7) + (pi % 2)
      const start = new Date(); start.setDate(start.getDate() - ago); start.setHours(17, 5 + pi * 4, 0, 0)
      const a = assignments.find((x) => x.planId === plan.id && x.athleteId === id)
      const s = startSession(`s-${id}-${w}-${k}`, plan, a, exercises, id)
      s.startedAt = start.toISOString()
      s.finishedAt = new Date(start.getTime() + (48 + ((w + pi) % 4) * 5) * 60000).toISOString()
      s.rpe = 6 + ((w + pi + k) % 4)
      s.entries.forEach((e, ei) => e.sets.forEach((x, si) => {
        const back = Math.ceil(w * (ei ? 0.7 : 1)) * 2.5 * f * 0.6
        if (x.targetWeight !== null) {
          x.targetWeight = Math.max(20, r25(x.targetWeight - back)); x.weight = x.targetWeight
          if ((w + pi + ei) % 5 === 1) x.weight += 2.5
        } else x.targetReps = Math.max(3, x.targetReps - Math.round(w * (e.unit === 'sec' ? 2 : 0.2)))
        x.reps = x.targetReps
        if (si === e.sets.length - 1 && (w * 2 + pi + ei) % 4 === 0) x.reps -= e.unit === 'sec' ? 5 : 1
        x.done = true
      }))
      if (w === 0 && k === 1 && pi === 0) s.note = 'Beim Umsetzen lief es heute richtig gut.'
      sessions.push(s)
    })
  })
  const d: Data = { role: 'coach', me: null, group: { id: 'g', name: 'Leistungsgruppe U18' }, coaches: demoCoaches(), teams: demoTeams(), athletes, exercises, plans: [...plans, rehab.plan].map((p) => ({ ...p, items: p.items.map((i) => ({ ...i, total: true })) })), assignments: [...assignments, rehab.asg], sessions }
  addHome(d)
  return d
}

let db: Data
try { db = JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? seed() } catch { db = seed() }
// ältere gespeicherte Demo-Stände ergänzen
db.exercises = db.exercises.map((e) => ({ ...help(e.id), ...e, images: e.images ?? [] }))
db.teams ??= demoTeams().map((t) => ({ ...t, members: t.members.filter((m) => db.athletes.some((a) => a.id === m)) }))
db.plans = db.plans.map((p) => ({ ...p, teams: p.teams ?? [], home: p.home ?? false }))
if (!db.plans.some((p) => p.id === 'p4')) addHome(db)
db.coaches ??= demoCoaches()
if (db.plans.some((p) => p.starts === undefined)) {
  db.plans = db.plans.map((p) => ({ ...p, ...(p.id === 'p1' ? winter() : open) }))
  db.assignments = db.assignments.map((a) => ({ ...a, starts: null, ends: null }))
  if (db.athletes.some((a) => a.id === 'lea')) { const r = seedRehab(); db.plans.push(r.plan); db.assignments.push(r.asg) }
}
db = toTotals(db)
let listener = () => {}
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* Browser ohne Speicher */ } }
const commit = async (change?: () => void) => { change?.(); db = toTotals(db); persist(); listener() }
const upsert = <T extends { id: string }>(list: T[], x: T) => (list.some((y) => y.id === x.id) ? list.map((y) => (y.id === x.id ? x : y)) : [...list, x])

const pictures = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(KEY + '-bilder') ?? '{}') } catch { return {} } }
let shown: Record<string, string> = pictures()
let reminder: Reminder | null = null
// gleiche Regeln wie save_team in der Datenbank
function saveTeam(t: Team) {
  const old = db.teams.find((x) => x.id === t.id)?.members ?? []
  db.teams = upsert(db.teams, t)
  for (const p of db.plans.filter((x) => x.teams.includes(t.id))) {
    const inOther = (a: string) => db.teams.some((x) => p.teams.includes(x.id) && x.members.includes(a))
    db.assignments = db.assignments.filter((a) => a.planId !== p.id || !old.includes(a.athleteId) || inOther(a.athleteId))
    for (const athleteId of t.members.filter((m) => !old.includes(m))) if (!db.assignments.some((a) => a.planId === p.id && a.athleteId === athleteId)) db.assignments.push({ planId: p.id, athleteId, weights: {}, starts: null, ends: null })
  }
}

export const demo = {
  reset: () => commit(() => { const { role, me } = db; db = { ...toTotals(seed()), role, me } }),
  view: (me: string | null) => commit(() => { db.role = me ? 'athlete' : 'coach'; db.me = me }),
  people: () => db.athletes,
}

const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => '23456789ABCDEFGHJKMNPQRSTUVWXYZ2'[b & 31]).join('')

export const store: Store = {
  status: async () => 'ready',
  load: async () => {
    if (db.role === 'coach') return structuredClone(db)
    // gleiche Sicht wie mit den echten Zugriffsrechten: nur eigene Daten
    const assignments = db.assignments.filter((a) => a.athleteId === db.me)
    return structuredClone({
      ...db, assignments, athletes: db.athletes.filter((a) => a.id === db.me).map((a) => ({ ...a, code: undefined })),
      plans: db.plans.filter((p) => p.active && assignments.some((a) => a.planId === p.id)), sessions: db.sessions.filter((s) => s.athleteId === db.me), teams: [],
    })
  },
  subscribe: (cb) => { listener = cb; return () => { listener = () => {} } },
  pending: () => 0,
  claim: async () => {}, coachLogin: async () => {}, coachSignup: async () => true, createGroup: async () => {}, signOut: async () => {}, joinAsCoach: async () => {}, inviteCoach: async () => newCode(),
  renameCoach: (name) => commit(() => { db.coaches = db.coaches.map((c) => (c.me ? { ...c, name } : c)) }),
  removeCoach: (id) => commit(() => { db.coaches = db.coaches.filter((c) => c.id !== id) }),
  addAthlete: (name, team) => commit(() => {
    const id = uid()
    db.athletes.push({ id, name, code: newCode(), connected: false })
    if (team) saveTeam({ ...team, members: [...team.members, id] })
  }),
  saveTeam: (t) => commit(() => saveTeam(t)),
  deleteTeam: (id) => commit(() => { db.teams = db.teams.filter((t) => t.id !== id); db.plans = db.plans.map((p) => ({ ...p, teams: p.teams.filter((t) => t !== id) })) }),
  image: async (id) => shown[id] ?? '',
  reminder: async () => ({ can: 'yes', value: reminder }),
  setReminder: async (r) => { reminder = r },
  // gleiche Regeln wie month_ranking in der Datenbank
  ranking: async (month) => {
    const all = db.athletes.map((a) => ({ name: a.name, me: a.id === db.me, days: new Set(db.sessions.filter((s) => s.athleteId === a.id && s.finishedAt && s.entries.some((e) => e.sets.some((x) => x.done)))
      .map((s) => isoDay(new Date(s.startedAt))).filter((d) => d.slice(0, 7) === month.slice(0, 7))).size }))
    return all.map((a) => ({ ...a, place: 1 + all.filter((b) => b.days > a.days).length })).sort((a, b) => a.place - b.place || a.name.localeCompare(b.name))
  },
  testReminder: async () => { throw new Error('In der Demo kommen keine Mitteilungen.') },
  renameAthlete: (id, name) => commit(() => { db.athletes = db.athletes.map((a) => (a.id === id ? { ...a, name } : a)) }),
  resetCode: (id) => commit(() => { db.athletes = db.athletes.map((a) => (a.id === id ? { ...a, code: newCode(), connected: false } : a)) }),
  deleteAthlete: (id) => commit(() => {
    db.athletes = db.athletes.filter((a) => a.id !== id); db.teams = db.teams.map((t) => ({ ...t, members: t.members.filter((m) => m !== id) })); db.assignments = db.assignments.filter((a) => a.athleteId !== id); db.sessions = db.sessions.filter((s) => s.athleteId !== id)
  }),
  saveExercise: (e, added) => commit(() => {
    db.exercises = upsert(db.exercises, e)
    const used = new Set(db.exercises.flatMap((x) => x.images))
    shown = Object.fromEntries(Object.entries({ ...shown, ...added }).filter(([id]) => used.has(id)))
    try { localStorage.setItem(KEY + '-bilder', JSON.stringify(shown)) } catch { /* Speicher voll: Bild bleibt bis zum Neuladen */ }
  }),
  savePlan: (p, a) => commit(() => { db.plans = upsert(db.plans, p); db.assignments = [...db.assignments.filter((x) => x.planId !== p.id), ...a] }),
  deletePlan: (id) => commit(() => { db.plans = db.plans.filter((p) => p.id !== id); db.assignments = db.assignments.filter((a) => a.planId !== id) }),
  saveSession: (s) => commit(() => { db.sessions = upsert(db.sessions, structuredClone(s)) }),
  deleteSession: (id) => commit(() => { db.sessions = db.sessions.filter((s) => s.id !== id) }),
}
