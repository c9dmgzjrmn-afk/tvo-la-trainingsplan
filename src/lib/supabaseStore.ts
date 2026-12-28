import { toTotals } from './bar'
import { createClient, type AuthError, type PostgrestError } from '@supabase/supabase-js'
import type { Data, Rank, Reminder, Session, Store, Team } from '../types'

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
  [/null value in column "at"|Nur für Athleten/i, 'Dafür muss die Datenbank erst ergänzt werden.'],
  [/rate limit/i, 'Zu viele Versuche. Bitte warte ein paar Minuten.'],
  [/failed to fetch|network|load failed/i, 'Keine Verbindung. Bitte versuche es mit Internet noch einmal.'],
]
const german = (m: string) => GERMAN.find(([r]) => r.test(m))?.[1] ?? m
function ok<T>(r: { data: T; error: PostgrestError | AuthError | null }): NonNullable<T> {
  if (r.error) throw new Error(german(r.error.message))
  return r.data as NonNullable<T>
}
/** Wie run, aber ohne sofortiges Nachladen */
const must = async (q: PromiseLike<{ error: PostgrestError | null }>) => { ok({ data: null, error: (await q).error }) }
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
  return toTotals({ ...d, coaches: d.coaches ?? [], teams: d.teams ?? [],
    exercises: d.exercises.map((e) => ({ ...e, images: e.images ?? [] })), plans: d.plans.map((p) => ({ ...p, teams: p.teams ?? [], home: p.home ?? false })), sessions: [...d.sessions.filter((s) => !(s.id in q)), ...Object.values(q).flatMap((x) => (x.session && (d.role === 'coach' || x.session.athleteId === d.me) ? [x.session] : []))] })
}

async function allSessions() {
  const out = []
  for (let from = 0; ; from += 500) {
    const page = ok(await sb.from('sessions').select('*').order('started_at', { ascending: false }).order('id').range(from, from + 499))
    out.push(...page)
    if (page.length < 500) return out
  }
}

/** Leer statt Fehler, solange eine Ergänzung der Datenbank noch nicht eingespielt ist */
const optional = <T,>(r: { data: T[] | null; error: PostgrestError | null }): T[] => (r.error?.code === 'PGRST205' ? [] : ok(r))

// Bilder ändern sich nie. Einmal geladen, bleiben sie auf dem Handy und sind auch ohne Netz da.
const PICS = 'kraftraum-bilder', picUrl = (id: string) => `./bild/${id}`
const pics = () => ('caches' in window ? caches.open(PICS).catch(() => null) : Promise.resolve(null))
async function image(id: string): Promise<string> {
  const cache = await pics(), hit = await cache?.match(picUrl(id))
  if (hit) return hit.text()
  const { data } = ok(await sb.from('exercise_images').select('data').eq('id', id).single())
  await cache?.put(picUrl(id), new Response(data)).catch(() => {})
  return data
}
async function keepImages(ids: string[]) {
  const cache = await pics()
  if (!cache) return
  const want = new Set(ids.map((id) => new URL(picUrl(id), location.href).href))
  for (const r of await cache.keys()) if (!want.delete(r.url)) await cache.delete(r)
  for (const url of want) await image(url.split('/').pop()!)
}

// Erinnerungen laufen über die Push-Dienste von Google, Apple und Mozilla
const iPhone = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1)
const pushOk = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const subscription = async () => (pushOk() ? (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null : null)
async function setReminder(r: Reminder | null) {
  let sub = await subscription()
  if (!r) {
    if (sub) { await must(sb.rpc('drop_reminder', { p_endpoint: sub.endpoint })); await sub.unsubscribe() }
    return
  }
  // Erst fragen: Das iPhone erlaubt die Frage nur direkt nach dem Antippen
  if (await Notification.requestPermission() !== 'granted') throw new Error('Mitteilungen sind für diese App gesperrt. Erlaube sie in den Einstellungen deines Handys.')
  const key = ok(await sb.rpc('push_key')) as string
  if (!sub) {
    const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    const reg = await navigator.serviceWorker.ready
    try { sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw }) } catch { throw new Error('Das Handy konnte die Erinnerung nicht einrichten. Prüfe die Verbindung und versuche es noch einmal.') }
  }
  const { keys } = sub.toJSON()
  await must(sb.rpc('set_reminder', { p_endpoint: sub.endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth, p_at: r.time, p_day_before: r.dayBefore }))
}

async function fetchData(): Promise<Data | null> {
  const user = (await sb.auth.getSession()).data.session?.user
  if (!user) return null
  const groups = ok(await sb.from('groups').select('*'))
  if (!groups.length) return null
  const [athletes, codes, exercises, plans, assignments, sessions, coachRows, teams, members, images] = await Promise.all([
    sb.from('athletes').select('*').order('name').then(ok), sb.from('athlete_codes').select('*').then(ok), sb.from('exercises').select('*').order('name').then(ok),
    sb.from('plans').select('*').order('created_at').then(ok), sb.from('assignments').select('*').then(ok), allSessions(),
    // Fehlt die Tabelle noch (02-mehrere-trainer.sql), gilt nur der Gründer als Trainer
    sb.from('coaches').select('*').order('created_at').then(optional),
    sb.from('teams').select('*').order('created_at').then(optional), sb.from('team_members').select('*').then(optional),
    sb.from('exercise_images').select('id, exercise_id').order('pos').then(optional),
  ])
  void keepImages(images.map((i) => i.id)).catch(() => {})
  const coach = groups[0].coach_id === user.id || coachRows.some((c) => c.user_id === user.id)
  return {
    role: coach ? 'coach' : 'athlete', me: coach ? null : athletes[0]?.id ?? null, group: { id: groups[0].id, name: groups[0].name },
    coaches: coachRows.map((c) => ({ id: c.user_id, name: c.name, me: c.user_id === user.id, founder: c.user_id === groups[0].coach_id })),
    athletes: athletes.map((a) => ({ id: a.id, name: a.name, connected: Boolean(a.user_id), code: codes.find((c) => c.athlete_id === a.id)?.code })),
    teams: teams.map((t) => ({ id: t.id, name: t.name, members: members.filter((m) => m.team_id === t.id).map((m) => m.athlete_id) })),
    exercises: exercises.map((e) => ({ id: e.id, name: e.name, category: e.category, unit: e.unit, bar: e.bar, hands: null, archived: e.archived, cues: e.cues, videos: e.videos, images: images.filter((i) => i.exercise_id === e.id).map((i) => i.id) })),
    plans: plans.map((p) => ({ id: p.id, title: p.title, note: p.note, days: p.days, active: p.active, items: p.items, starts: p.starts, ends: p.ends, exclusive: p.exclusive, teams: p.teams ?? [], home: p.home ?? false })),
    assignments: assignments.map((a) => ({ planId: a.plan_id, athleteId: a.athlete_id, weights: a.weights, starts: a.starts, ends: a.ends })),
    sessions: sessions.map((s) => ({
      id: s.id, athleteId: s.athlete_id, planId: s.plan_id, planTitle: s.plan_title, startedAt: s.started_at, finishedAt: s.finished_at, rpe: s.rpe, note: s.note, entries: s.entries,
    })),
  }
}

const saveTeam = (t: Team) => run(sb.rpc('save_team', { p_id: t.id, p_name: t.name, p_members: t.members }))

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
    await setReminder(null).catch(() => {})
    await sb.auth.signOut({ scope: 'local' })
    localStorage.removeItem(CACHE); localStorage.removeItem(QUEUE)
  },
  addAthlete: async (name, team) => {
    const id = ok(await sb.rpc('add_athlete', { p_name: name })) as string
    if (team) await saveTeam({ ...team, members: [...team.members, id] })
    else listener()
  },
  renameAthlete: (id, name) => run(sb.from('athletes').update({ name }).eq('id', id)),
  resetCode: (id) => run(sb.rpc('reset_code', { p_athlete: id })),
  deleteAthlete: (id) => run(sb.from('athletes').delete().eq('id', id)),
  saveTeam,
  deleteTeam: (id) => run(sb.rpc('delete_team', { p_id: id })),
  image, setReminder,
  reminder: async () => {
    if (!pushOk()) return { can: iPhone() ? 'install' : 'no', value: null }
    const sub = await subscription()
    if (sub) return { can: 'yes', value: (await sb.rpc('my_reminder', { p_endpoint: sub.endpoint })).data as Reminder | null }
    const { data, error } = await sb.rpc('push_key')
    if (error && !/could not find/i.test(error.message)) ok({ data, error })
    return { can: data ? 'yes' : 'setup', value: null }
  },
  ranking: async (month) => {
    const { data, error } = await sb.rpc('month_ranking', { p_month: month })
    return error?.code === 'PGRST202' ? null : ok({ data, error }) as Rank[]
  },
  testReminder: async () => { await must(sb.rpc('test_reminder')) },
  saveExercise: async (e, added) => {
    const g = ok(await sb.from('groups').select('id').single())
    await must(sb.from('exercises').upsert({ id: e.id, group_id: g.id, name: e.name, category: e.category, unit: e.unit, bar: e.bar ? 20 : null, archived: e.archived, cues: e.cues, videos: e.videos }))
    const old = optional(await sb.from('exercise_images').select('id').eq('exercise_id', e.id)).map((i) => i.id).filter((id) => !e.images.includes(id))
    if (old.length) await must(sb.from('exercise_images').delete().in('id', old))
    const rows = e.images.flatMap((id, pos) => (added[id] ? [{ id, exercise_id: e.id, pos, data: added[id] }] : []))
    if (rows.length) await must(sb.from('exercise_images').insert(rows))
    listener()
  },
  savePlan: (p, a) => run(sb.rpc('save_plan', { p_plan: p, p_assignments: a })),
  deletePlan: (id) => run(sb.from('plans').delete().eq('id', id)),
  saveSession: async (s) => enqueue(s.id, s),
  deleteSession: async (id) => enqueue(id, null),
}
