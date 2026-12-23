import type { Assignment, Plan } from '../types'

const pad = (n: number) => String(n).padStart(2, '0')
/** Tag in Ortszeit als JJJJ-MM-TT */
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export interface Period { from: string | null; until: string | null }

/** Zeitraum für einen Athleten: eigenes Datum, sonst das vom Plan */
export const period = (p: Plan, a?: Assignment): Period => ({ from: a?.starts ?? p.starts, until: a?.ends ?? p.ends })
export function phase({ from, until }: Period, today = isoDay()): 'now' | 'later' | 'past' {
  if (until && until < today) return 'past'
  return from && from > today ? 'later' : 'now'
}

function day(s: string): string {
  const [y, m, d] = s.split('-').map(Number)
  return `${d}.${m}.${y === new Date().getFullYear() ? '' : y}`
}
export function periodText({ from, until }: Period): string {
  if (from && until) return `${day(from)} bis ${day(until)}`
  if (from) return `ab ${day(from)}`
  return until ? `bis ${day(until)}` : 'unbegrenzt'
}

/** Was gilt für diesen Athleten? "replaced": ein anderer Plan ersetzt ihn gerade */
export function athletePlans(plans: Plan[], assignments: Assignment[], athleteId: string, today = isoDay()) {
  const own = plans.filter((p) => p.active).flatMap((plan) => {
    const asg = assignments.find((a) => a.planId === plan.id && a.athleteId === athleteId)
    return asg ? [{ plan, asg, period: period(plan, asg), phase: phase(period(plan, asg), today) }] : []
  })
  const only = own.some((x) => x.phase === 'now' && x.plan.exclusive)
  return own.map((x) => ({ ...x, state: x.phase === 'now' && only && !x.plan.exclusive ? ('replaced' as const) : x.phase }))
}
