import type { GlanceAgent, GlanceCredit, GlanceRole, GlanceSnapshot } from '../types'
import { oneLine } from './words'

const NAMES: Readonly<Record<string, GlanceRole>> = {
  worker: 'worker', workers: 'worker', setup: 'worker', docs: 'worker',
  verifier: 'verifier', verify: 'verifier', checker: 'verifier',
  judge: 'judge', eval: 'judge', evals: 'judge',
}

const LABEL = /^\s*([a-z]+(?:\s*(?:\+|&|\/|,|and)\s*[a-z]+)*)\s*:\s*/i
const CHECKS = /^(re-?)?(verify|verification|review|validate|audit|double-check)\b/i
const JUDGES = /^(judge|grade|evaluate)\b/i

const labelled = (description: string): GlanceRole[] => {
  const names = LABEL.exec(description)?.[1]?.toLowerCase().split(/\s*(?:\+|&|\/|,|\band\b)\s*/) ?? []
  const roles = names.map(name => (Object.hasOwn(NAMES, name) ? NAMES[name] : undefined))
  return roles.every(role => role !== undefined) ? [...new Set(roles as GlanceRole[])] : []
}

/**
 * The roles of a helper: from its label ("Verifier: check login"), else from
 * what it was started as or asked to do ("Review the login fix"). Anything
 * else is a worker, so a check is never claimed for work that was not one.
 */
export const rolesOf = (description: string, type = ''): GlanceRole[] => {
  const own = labelled(description)
  if (own.length > 0) return own
  if (/review|verif|audit/i.test(type) || CHECKS.test(description.trim())) return ['verifier']
  return JUDGES.test(description.trim()) || /judge|grader/i.test(type) ? ['judge'] : ['worker']
}

export const MAIN = 'main agent'

/** What the helper was asked to do, without its role label. */
const jobOf = (a: GlanceAgent) =>
  oneLine(labelled(a.label).length > 0 ? a.label.replace(LABEL, '') : a.label, 200) || 'a task'

const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [])

/**
 * Who does a step: the helpers not yet named by an earlier step, or the main
 * agent. With several steps open at once, only helpers whose job shares a word
 * with the step count. A step being finished counts only finished helpers.
 */
export const creditFor = (
  s: GlanceSnapshot,
  title: string,
  isFinished: boolean,
): GlanceCredit & { ids: string[] } => {
  const isAlone = s.tasks.filter(t => t.status === 'in_progress').length <= 1
  const words = wordsOf(title)
  const mine = s.agents.filter(
    a =>
      !a.isCredited &&
      (a.status === 'done' || (!isFinished && a.status === 'running')) &&
      (isAlone || [...wordsOf(a.label)].some(w => words.has(w))),
  )
  if (mine.length === 0) return { roles: ['worker'], who: MAIN, ids: [] }
  return {
    roles: [...new Set(mine.flatMap(a => a.roles))],
    who: [...new Set(mine.map(a => `${a.model} helper`))].join(', '),
    ids: mine.map(a => a.id),
  }
}

export type NodeState = 'done' | 'active' | 'todo' | 'problem'
export type TeamTask = { state: NodeState; text: string; who: string | null }
export type TeamRole = { name: string; state: NodeState; tasks: TeamTask[] }

const RECENT_WORK = 4

/** The six roles, each with the tasks it finished, has under way or has to do. */
export const teamOf = (s: GlanceSnapshot): TeamRole[] => {
  const isOver = s.status === 'idle' && s.ended !== null
  const isReady = isOver && s.ended === 'answer'
  const note = (text: string): TeamTask => ({ state: 'todo', text, who: null })
  const work: Record<GlanceRole, TeamTask[]> = { worker: [], verifier: [], judge: [] }
  const put = (roles: readonly GlanceRole[], task: TeamTask) => {
    // One helper that both checks and judges is one check, not two.
    const isBoth = roles.includes('verifier') && roles.includes('judge')
    for (const role of roles) {
      work[role].push(isBoth && role === 'judge' ? { ...task, text: 'Same helper as Checker', who: null } : task)
    }
  }

  const named = new Set<string>()
  for (const t of s.tasks) {
    if (t.status === 'pending') {
      put(['worker'], { state: 'todo', text: t.title, who: null })
    } else if (t.status === 'completed') {
      const by = t.by ?? { roles: ['worker' as const], who: MAIN }
      put(by.roles, { state: 'done', text: t.title, who: by.who })
    } else {
      const { roles, who, ids } = creditFor(s, t.title, false)
      ids.forEach(id => named.add(id))
      put(roles, { state: isOver ? 'problem' : 'active', text: t.title, who: isOver ? 'not finished' : who })
    }
  }
  for (const a of s.agents) {
    if (a.isCredited || named.has(a.id)) continue
    const state = a.status === 'running' ? 'active' : a.status === 'done' ? 'done' : 'problem'
    put(a.roles, { state, text: jobOf(a), who: `${a.model} helper${state === 'problem' ? ', stopped early' : ''}` })
  }
  // With no step list, the main agent's own latest work stands in for it.
  if (s.tasks.length === 0) {
    for (const a of s.activity.filter(one => one.isWork).slice(-RECENT_WORK)) {
      const state = a.status === 'running' ? 'active' : a.status === 'done' ? 'done' : 'problem'
      put(['worker'], { state, text: a.text, who: state === 'problem' ? `${MAIN}, did not work` : MAIN })
    }
  }

  const stateOf = (tasks: readonly TeamTask[]): NodeState => {
    if (tasks.some(t => t.state === 'active')) return 'active'
    if (tasks.length === 0 || tasks.every(t => t.state === 'todo')) return 'todo'
    if (tasks.at(-1)!.state === 'problem') return 'problem'
    if (tasks.some(t => t.state === 'todo')) return isOver ? 'problem' : 'active'
    return 'done'
  }
  const role = (name: string, tasks: TeamTask[], none: string): TeamRole => ({
    name, state: stateOf(tasks), tasks: tasks.length > 0 ? tasks : [note(none)],
  })
  // A check that ended is not a check that passed: point at its report.
  const checks = (tasks: TeamTask[]) =>
    tasks.map(t => (t.state === 'done' && t.who !== null ? { ...t, who: `${t.who}, report is in` } : t))

  const steps = s.tasks.length
  return [
    {
      name: 'Planner',
      state: steps || isOver || s.agents.length ? 'done' : 'active',
      tasks: [note(steps ? `${steps} step${steps === 1 ? '' : 's'} planned` : 'No step list')],
    },
    role('Workers', work.worker, isOver ? 'No work was needed' : 'Not started'),
    role('Checker', checks(work.verifier), isOver ? 'No separate check ran' : 'Not started'),
    role('Judge', checks(work.judge), isOver ? 'No separate judge ran' : 'Not started'),
    { name: 'Your review', state: isReady ? 'active' : 'todo', tasks: [note(isReady ? 'Ready for you' : 'Not yet')] },
    {
      name: 'Memory',
      state: s.hasSavedMemory ? 'done' : 'todo',
      tasks: [note(s.hasSavedMemory ? 'Lessons saved' : isOver ? 'Nothing saved' : 'Not yet')],
    },
  ]
}
