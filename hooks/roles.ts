import type { GlanceRole, GlanceSnapshot } from '../types'

const NAMES: Readonly<Record<string, GlanceRole>> = {
  worker: 'worker', workers: 'worker', setup: 'worker', docs: 'worker',
  verifier: 'verifier', verify: 'verifier', checker: 'verifier',
  judge: 'judge', eval: 'judge', evals: 'judge',
}

/**
 * The roles a helper says it has: "Verifier: check login" or
 * "Verifier + Judge: check login". No label, or one not known, is a worker:
 * the panel never guesses that a check was independent.
 */
export const rolesOf = (description: string): GlanceRole[] => {
  const label = /^\s*([a-z]+(?:\s*(?:\+|&|\/|,|and)\s*[a-z]+)*)\s*:/i.exec(description)?.[1]
  const names = label?.toLowerCase().split(/\s*(?:\+|&|\/|,|\band\b)\s*/) ?? []
  const roles = names.map(name => (Object.hasOwn(NAMES, name) ? NAMES[name] : undefined))
  return roles.length > 0 && roles.every(role => role !== undefined)
    ? [...new Set(roles as GlanceRole[])]
    : ['worker']
}

export type TeamRow = { name: string; state: 'done' | 'active' | 'todo' | 'problem'; note: string }

export const hasTeam = (s: GlanceSnapshot): boolean =>
  s.agents.length > 0 || s.skills.includes('Coding team')

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export const teamRows = (s: GlanceSnapshot): TeamRow[] => {
  const isOver = s.status === 'idle' && s.ended !== null
  const isRunning = s.agents.some(a => a.status === 'running')
  const isReady = isOver && s.ended === 'answer'

  const helpers = (name: string, role: GlanceRole, none: string): TeamRow => {
    const mine = s.agents.filter(a => a.roles.includes(role))
    const active = mine.filter(a => a.status === 'running')
    const failed = mine.filter(a => a.status === 'failed').length
    if (mine.length === 0) return { name, state: 'todo', note: isOver ? none : 'not started' }
    const models = [...new Set((active.length ? active : mine).map(a => a.model))].join(', ')
    const isShared = role === 'judge' && mine.some(a => a.roles.includes('verifier'))
    const extra = isShared ? 'same helper as Checker' : models
    if (active.length) return { name, state: 'active', note: `${active.length} working · ${extra}` }
    if (failed) return { name, state: 'problem', note: `${failed} of ${mine.length} stopped early` }
    return { name, state: 'done', note: `${mine.length} finished · ${extra}` }
  }

  return [
    {
      name: 'Planner',
      state: isOver || isRunning ? 'done' : s.status === 'idle' ? 'todo' : 'active',
      note: s.tasks.length ? `${count(s.tasks.length, 'step')} planned` : 'no step list',
    },
    helpers('Workers', 'worker', 'none used'),
    helpers('Checker', 'verifier', 'no separate check ran'),
    helpers('Judge', 'judge', 'no separate judge ran'),
    {
      name: 'Your review',
      state: isReady ? 'active' : 'todo',
      note: isReady ? 'ready for you' : 'not yet',
    },
    {
      name: 'Memory',
      state: s.hasSavedMemory ? 'done' : 'todo',
      note: s.hasSavedMemory ? 'lessons saved' : isOver ? 'nothing saved' : 'not yet',
    },
  ]
}
