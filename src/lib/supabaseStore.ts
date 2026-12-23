import { createClient, type AuthError, type PostgrestError } from '@supabase/supabase-js'
import type { Data, Session, Store } from '../types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const isConfigured = Boolean(url && key)
const sb = createClient(url || 'http://localhost:54321', key || 'missing')

// Im Kraftraum ist der Empfang oft schlecht. Darum landet jede Eingabe zuerst
// in einer Warteschlange auf dem Handy und wird übertragen, sobald es geht.
const CACHE = 'kraftraum-cache', QUEUE = 'kraftraum-queue'
type Queue = Record<string, { v: number; session: Session | null }> // null = gelöscht
const read = <T,>(k: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? fallback } catch { return fallback } }
const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v))
let listener = () => {}

const GERMAN: [RegExp, string][] = [
  [/invalid login credentials/i, 'E-Mail oder Passwort stimmt nicht.'],
  [/already registered/i, 'Für diese E-Mail gibt es schon ein Konto.'],
  [/email not confirmed/i, 'Bitte bestätige zuerst den Link in deiner E-Mail.'],
  [/anonymous sign-ins are disabled/i, 'Die Anmeldung mit Code ist noch nicht freigeschaltet. Sag deinem Trainer Bescheid.'],
  [/could not find the (function|table)/i, 'Dafür muss die Datenbank erst ergänzt werden.'],
  [/rate limit/i, 'Zu viele Versuche. Bitte warte ein paar Minuten.'],
  [/failed to fetch|network|load failed/i, 'Keine Verbindung. Bitte versuche es mit Internet noch einmal.'],
]
const german = (m: string) => GERMAN.find(([r]) => r.test(m))?.[1] ?? m
function ok<T>(r: { data: T; error: PostgrestError | AuthError | null }): NonNullable<T> {
  if (r.error) throw new Error(german(r.error.message))
  return r.data as NonNullable<T>
}
const run = async (q: PromiseLike<{ error: PostgrestError | null }>) => { ok({ data: null, ...(await q) }); listener() }

const toRow = (s: Session) => ({
  id: s.id, athlete_id: s.athleteId, plan_id: s.planId, plan_title: s.planTitle, started_at: s.startedAt,
  finished_at: s.finishedAt, rpe: s.rpe, note: s.note, entries: s.entries,
})

let flushing: Promise<void> | null = null
function flush(): Promise<void> {
  flushing ??= (async () => {
    let failed: Error | null = null
    const tried = new Set<string>()
    for (;;) {
      // Ein Eintrag, der nicht durchgeht, darf die anderen nicht aufhalten
      const next = Object.entries(read<Queue>(QUEUE, {})).find(([id, x]) => !tried.has(id + x.v))
      if (!next) break
      const [id, item] = next
      tried.add(id + item.v)
      const { error } = item.session ? await sb.from('sessions').upsert(toRow(item.session)) : await sb.from('sessions').delete().eq('id', id)
      if (error) { failed = new Error(error.message); continue }
      // nur entfernen, wenn in der Zwischenzeit nichts Neues eingetragen wurde
      const q = read<Queue>(QUEUE, {})
      if (q[id]?.v === item.v) { delete q[id]; write(QUEUE, q) }
    }
    if (failed) throw failed
  })().finally(() => { flushing = null })
  return flushing
}
const tryFlush = () => flush().then(() => listener(), () => {})
function enqueue(id: string, session: Session | null) {
  const q = read<Queue>(QUEUE, {})
  q[id] = { v: (q[id]?.v ?? 0) + Math.random() + 1, session }
  write(QUEUE, q)
  void tryFlush()
}
/** Noch nicht übertragene Eingaben gehen vor */
function withQueue(d: Data): Data {
  const q = read<Queue>(QUEUE, {})
  return { ...d, coaches: d.coaches ?? [], sessions: [...d.sessions.filter((s) => !(s.id in q)), ...Object.values(q).flatMap((x) => (x.session && (d.role === 'coach' || x.session.athleteId === d.me) ? [x.session] : []))] }
}

async function allSessions() {
  const out = []
  for (let from = 0; ; from += 500) {
    const page = ok(await sb.from('sessions').select('*').order('started_at', { ascending: false }).order('id').range(from, from + 499))
    out.push(...page)
    if (page.length < 500) return out
  }
}

async function fetchData(): Promise<Data | null> {
  const user = (await sb.auth.getSession()).data.session?.user
  if (!user) return null
  const groups = ok(await sb.from('groups').select('*'))
  if (!groups.length) return null
  const [athletes, codes, exercises, plans, assignments, sessions, coachRows] = await Promise.all([
    sb.from('athletes').select('*').order('name').then(ok), sb.from('athlete_codes').select('*').then(ok), sb.from('exercises').select('*').order('name').then(ok),
    sb.from('plans').select('*').order('created_at').then(ok), sb.from('assignments').select('*').then(ok), allSessions(),
    // Fehlt die Tabelle noch (02-mehrere-trainer.sql), gilt nur der Gründer als Trainer
    sb.from('coaches').select('*').order('created_at').then((r) => (r.error?.code === 'PGRST205' ? [] : ok(r))),
  ])
  const coach = groups[0].coach_id === user.id || coachRows.some((c) => c.user_id === user.id)
  return {
    role: coach ? 'coach' : 'athlete', me: coach ? null : athletes[0]?.id ?? null, group: { id: groups[0].id, name: groups[0].name },
    coaches: coachRows.map((c) => ({ id: c.user_id, name: c.name, me: c.user_id === user.id, founder: c.user_id === groups[0].coach_id })),
    athletes: athletes.map((a) => ({ id: a.id, name: a.name, connected: Boolean(a.user_id), code: codes.find((c) => c.athlete_id === a.id)?.code })),
    exercises: exercises.map((e) => ({ id: e.id, name: e.name, category: e.category, unit: e.unit, bar: e.bar === null ? null : Number(e.bar), archived: e.archived, cues: e.cues, videos: e.videos })),
    plans: plans.map((p) => ({ id: p.id, title: p.title, note: p.note, days: p.days, active: p.active, items: p.items, starts: p.starts, ends: p.ends, exclusive: p.exclusive })),
    assignments: assignments.map((a) => ({ planId: a.plan_id, athleteId: a.athlete_id, weights: a.weights, starts: a.starts, ends: a.ends })),
    sessions: sessions.map((s) => ({
      id: s.id, athleteId: s.athlete_id, planId: s.plan_id, planTitle: s.plan_title, startedAt: s.started_at, finishedAt: s.finished_at, rpe: s.rpe, note: s.note, entries: s.entries,
    })),
  }
}

export const store: Store = {
  status: async () => {
    const session = (await sb.auth.getSession()).data.session
    if (!session) return 'signedout'
    if (read<Data | null>(CACHE, null)) return 'ready'
    const groups = ok(await sb.from('groups').select('id'))
    return groups.length ? 'ready' : session.user.is_anonymous ? 'signedout' : 'nogroup'
  },
  load: async () => {
    await flush().catch(() => {})
    let data: Data | null
    try {
      data = await fetchData()
    } catch (e) {
      const cached = read<Data | null>(CACHE, null)
      if (cached) return withQueue(cached)
      throw e
    }
    if (!data) { localStorage.removeItem(CACHE); throw new Error('getrennt') }
    try { write(CACHE, data) } catch { /* Speicher voll: dann eben ohne Zwischenspeicher */ }
    return withQueue(data)
  },
  subscribe: (cb) => {
    listener = cb
    const channel = sb.channel('kraftraum')
    for (const table of ['sessions', 'plans', 'assignments']) channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => listener())
    channel.subscribe()
    const wake = () => { if (document.visibilityState === 'visible') { void tryFlush(); listener() } }
    addEventListener('online', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      listener = () => {}
      removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake)
      void sb.removeChannel(channel)
    }
  },
  pending: () => Object.keys(read<Queue>(QUEUE, {})).length,
  claim: async (code) => {
    if (!(await sb.auth.getSession()).data.session) ok(await sb.auth.signInAnonymously())
    ok(await sb.rpc('claim_athlete', { p_code: code }))
  },
  coachLogin: async (email, password) => { ok({ data: null, error: (await sb.auth.signInWithPassword({ email, password })).error }) },
  coachSignup: async (email, password) =>
    Boolean(ok(await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } })).session),
  createGroup: async (name) => { ok(await sb.rpc('create_group', { p_name: name })) },
  joinAsCoach: async (code, name) => { ok({ data: null, error: (await sb.rpc('join_as_coach', { p_code: code, p_name: name })).error }) },
  inviteCoach: async () => ok(await sb.rpc('invite_coach')) as string,
  renameCoach: async (name) => {
    const id = (await sb.auth.getSession()).data.session?.user.id
    await run(sb.from('coaches').update({ name }).eq('user_id', id ?? ''))
  },
  removeCoach: (id) => run(sb.rpc('remove_coach', { p_user: id })),
  signOut: async () => {
    if (Object.keys(read<Queue>(QUEUE, {})).length) await flush().catch(() => { throw new Error('Ein Training ist noch nicht übertragen. Bitte melde dich mit Internet ab.') })
    await sb.auth.signOut({ scope: 'local' })
    localStorage.removeItem(CACHE); localStorage.removeItem(QUEUE)
  },
  addAthlete: (name) => run(sb.rpc('add_athlete', { p_name: name })),
  renameAthlete: (id, name) => run(sb.from('athletes').update({ name }).eq('id', id)),
  resetCode: (id) => run(sb.rpc('reset_code', { p_athlete: id })),
  deleteAthlete: (id) => run(sb.from('athletes').delete().eq('id', id)),
  saveExercise: async (e) => {
    const g = ok(await sb.from('groups').select('id').single())
    await run(sb.from('exercises').upsert({ id: e.id, group_id: g.id, name: e.name, category: e.category, unit: e.unit, bar: e.bar, archived: e.archived, cues: e.cues, videos: e.videos }))
  },
  savePlan: (p, a) => run(sb.rpc('save_plan', { p_plan: p, p_assignments: a })),
  deletePlan: (id) => run(sb.from('plans').delete().eq('id', id)),
  saveSession: async (s) => enqueue(s.id, s),
  deleteSession: async (id) => enqueue(id, null),
}
