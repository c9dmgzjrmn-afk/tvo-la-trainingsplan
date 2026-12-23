export type Unit = 'kg' | 'bw' | 'sec'
export interface Group { id: string; name: string }
export interface Athlete { id: string; name: string; code?: string; connected: boolean }
/** bar: Übung mit Scheiben auf einer Stange. Eingetragen werden nur die Scheiben, ohne Stange. */
export interface Exercise { id: string; name: string; category: string; unit: Unit; bar: boolean; archived: boolean; cues: string; videos: string[] }
/** reps bedeutet bei unit "sec" Sekunden */
export interface SetSpec { reps: number; weight: number | null }
export interface PlanItem { id: string; exerciseId: string; sets: SetSpec[]; rest: number | null; note: string }
export interface Plan { id: string; title: string; note: string; days: number[]; active: boolean; items: PlanItem[]
  /** Zeitraum als JJJJ-MM-TT, null = offen */
  starts: string | null; ends: string | null
  /** ersetzt in seinem Zeitraum alle anderen Pläne */
  exclusive: boolean }
/** weights: Übung im Plan -> eigenes Gewicht je Satz, null = Gewicht aus dem Plan */
export interface Assignment { planId: string; athleteId: string; weights: Record<string, (number | null)[]>
  /** eigener Zeitraum, null = wie im Plan */
  starts: string | null; ends: string | null }
export interface SetResult { targetReps: number; targetWeight: number | null; reps: number; weight: number | null; done: boolean }
export interface Entry { itemId: string; exerciseId: string; name: string; unit: Unit; bar: boolean; rest: number | null; note: string; sets: SetResult[] }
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
  addAthlete(name: string): Promise<void>
  renameAthlete(id: string, name: string): Promise<void>
  resetCode(id: string): Promise<void>
  deleteAthlete(id: string): Promise<void>
  saveExercise(e: Exercise): Promise<void>
  savePlan(p: Plan, a: Assignment[]): Promise<void>
  deletePlan(id: string): Promise<void>
  saveSession(s: Session): Promise<void>
  deleteSession(id: string): Promise<void>
}
