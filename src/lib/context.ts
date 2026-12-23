import { createContext, useContext } from 'react'
import type { Data, Session, Store } from '../types'

export interface AppCtx {
  data: Data
  store: Store
  /** Aktion ausführen, Erfolg oder Fehler als Hinweis zeigen. true = hat geklappt */
  act: (fn: () => Promise<void>, done?: string) => Promise<boolean>
  toast: (msg: string) => void
  /** Glückwunsch mit Konfetti */
  celebrate: (title: string, text: string) => void
  /** Training sofort auf dem Bildschirm und im Speicher ändern */
  putSession: (s: Session) => void
}
export const Ctx = createContext<AppCtx | null>(null)
export function useApp(): AppCtx {
  const c = useContext(Ctx)
  if (!c) throw new Error('no context')
  return c
}
