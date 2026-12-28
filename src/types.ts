export type Unit = 'kg' | 'bw' | 'sec'
/** Kurzhanteln: Gewicht pro Hantel oder beider Hanteln zusammen */
export type Hands = 'each' | 'both'
export interface Group { id: string; name: string }
export interface Athlete { id: string; name: string; code?: string; connected: boolean }
/** bar: Gewicht der Stange, null = keine Stange. hands: null = keine Kurzhanteln. Alle Gewichte in der App sind Gesamtgewichte mit Stange. */
export interface Exercise { id: string; name: string; category: string; unit: Unit; bar: number | null; hands: Hands | null; archived: boolean; cues: string; videos: string[]
  /** Kennungen der Bilder, Inhalt über store.image */
  images: string[] }
/** reps bedeutet bei unit "sec" Sekunden */
export interface SetSpec { reps: number; weight: number | null }
export interface PlanItem { id: string; exerciseId: string; sets: SetSpec[]; rest: number | null; note: string
  /** gesetzt = Gewichte sind mit Stange, siehe lib/bar.ts */
  total?: boolean
  /** so sind die Gewichte gemeint, fehlt = pro Hantel */
  hands?: Hands | null }
export interface Plan { id: string; title: string; note: string; days: number[]; active: boolean; items: PlanItem[]
  /** Zeitraum als JJJJ-MM-TT, null = offen */
  starts: string | null; ends: string | null
  /** ersetzt in seinem Zeitraum alle anderen Pläne */
  exclusive: boolean
  /** Trainingsgruppen, für die der Plan gedacht ist. Wer neu dazukommt, erhält ihn automatisch. */
  teams: string[]
  /** Alternative für zuhause, wenn jemand nicht zum Training kommen kann */
  home: boolean }
export interface Team { id: string; name: string; members: string[] }
/** Platz in der Monatswertung, days = Tage mit Training */
export interface Rank { place: number; name: string; days: number; me: boolean }
/** Mitteilungen auf diesem Handy. time: Erinnerung am Trainingstag als HH:MM, null = nur Monatssieger */
export interface Reminder { time: string | null; dayBefore: boolean }
/** install: iPhone, App liegt noch nicht auf dem Home-Bildschirm. setup: Server fehlt noch */
export interface ReminderState { can: 'yes' | 'install' | 'no' | 'setup'; value: Reminder | null }
/** weights: Übung im Plan -> eigenes Gewicht je Satz, null = Gewicht aus dem Plan */
export interface Assignment { planId: string; athleteId: string; weights: Record<string, (number | null)[]>
  /** eigener Zeitraum, null = wie im Plan */
  starts: string | null; ends: string | null }
export interface SetResult { targetReps: number; targetWeight: number | null; reps: number; weight: number | null; done: boolean }
export interface Entry { itemId: string; exerciseId: string; name: string; unit: Unit; bar: number | null; hands?: Hands | null; rest: number | null; note: string; sets: SetResult[] }
export interface Session {
  id: string; athleteId: string; planId: string | null; planTitle: string
  startedAt: string; finishedAt: string | null; rpe: number | null; note: string; entries: Entry[]
}
export interface Coach { id: string; name: string; me: boolean; founder: boolean }
export interface Data {
  role: 'coach' | 'athlete'
  me: string | null
  group: Group
  coaches: Coach[]
  athletes: Athlete[]
  teams: Team[]
  exercises: Exercise[]
  plans: Plan[]
  assignments: Assignment[]
  sessions: Session[]
}
export type Status = 'signedout' | 'nogroup' | 'ready'
export interface Store {
  status(): Promise<Status>
  load(): Promise<Data>
  subscribe(cb: () => void): () => void
  pending(): number
  claim(code: string): Promise<void>
  coachLogin(email: string, password: string): Promise<void>
  /** true: sofort angemeldet, false: E-Mail muss noch bestätigt werden */
  coachSignup(email: string, password: string): Promise<boolean>
  createGroup(name: string): Promise<void>
  joinAsCoach(code: string, name: string): Promise<void>
  inviteCoach(): Promise<string>
  renameCoach(name: string): Promise<void>
  removeCoach(id: string): Promise<void>
  signOut(): Promise<void>
  addAthlete(name: string, team?: Team): Promise<void>
  renameAthlete(id: string, name: string): Promise<void>
  resetCode(id: string): Promise<void>
  deleteAthlete(id: string): Promise<void>
  /** added: neue Bilder, Kennung -> Bild als data-URL */
  saveExercise(e: Exercise, added: Record<string, string>): Promise<void>
  image(id: string): Promise<string>
  saveTeam(t: Team): Promise<void>
  deleteTeam(id: string): Promise<void>
  reminder(): Promise<ReminderState>
  setReminder(r: Reminder | null): Promise<void>
  testReminder(): Promise<void>
  /** Monat als JJJJ-MM-01. null = Datenbank kennt die Wertung noch nicht */
  ranking(month: string): Promise<Rank[] | null>
  savePlan(p: Plan, a: Assignment[]): Promise<void>
  deletePlan(id: string): Promise<void>
  saveSession(s: Session): Promise<void>
  deleteSession(id: string): Promise<void>
}
