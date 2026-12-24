import type { GlanceAgent, GlanceCredit, GlanceRole, GlanceSnapshot } from '../types'
import { oneLine } from './words'

const NAMES: Readonly<Record<string, GlanceRole>> = {
  worker: 'worker', workers: 'worker', setup: 'worker', docs: 'worker',
  verifier: 'verifier', verify: 'verifier', checker: 'verifier',
  judge: 'judge', eval: 'judge', evals: 'judge',
}

const LABEL = /^\s*([a-z]+(?:\s*(?:\+|&|\/|,|and)\s*[a-z]+)*)\s*:\s*/i
// Asked to check, and nothing more: "Review the fix".
const CHECKS = /^(re-?)?(verify|review|audit|double-check)\b/i
// Clear noun-first check jobs, not arbitrary mentions such as "review page".
const CHECK_JOB = /^(security|code|independent|implementation|regression|accessibility|performance) (review|audit|verification)(?:$|\s+(?:of|for)\b|\s*:)/i
const JUDGES = /^(judge|grade|evaluate)\b/i
// Named for the role itself: "verifier", "code-reviewer". Not "email verification".
const CHECKER = /^([\w.:]+ )?(reviewer|verifier|checker|auditor)$/i
const JUDGE = /^([\w.:]+ )?(judge|grader)$/i
// Work that touches a review is not one: "Fix review comments", "Review and fix it".
const WORK = /(?:^|\b(?:and|then)\s+|[,&+]\s*)(fix|add|build|write|implement|create|update|change|make|address|apply|edit|resolve|remove|refactor|debug|handle|set up)\b/i

const spaced = (name: string) => name.replace(/[_-]+/g, ' ').trim()
const jobRole = (job: string): GlanceRole | null => {
  const words = /^(re|double)-/i.test(job) ? job.trim() : spaced(job)
  if (WORK.test(words)) return null
  if (CHECKS.test(words) || CHECKER.test(words) || CHECK_JOB.test(words)) return 'verifier'
  return JUDGES.test(words) || JUDGE.test(words) ? 'judge' : null
}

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
  if (WORK.test(spaced(description))) return ['worker']
  return [jobRole(description) ?? jobRole(type) ?? 'worker']
}

export const MAIN = 'main agent'
const UNSURE = 'a helper or the main agent'

/** What the helper was asked to do, without its role label. */
const jobOf = (a: GlanceAgent) =>
  oneLine(labelled(a.label).length > 0 ? a.label.replace(LABEL, '') : a.label) || 'a task'

const SMALL_WORDS = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'then'])
const wordsOf = (text: string) =>
  new Set((text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter(word => !SMALL_WORDS.has(word)))

/** What kind of step a title names. Here "Check the fix" is a check. */
const stepRole = (title: string): GlanceRole =>
  WORK.test(title) ? 'worker'
  : /\b(grade|judge|evaluate)\b/i.test(title) ? 'judge'
  : /\b(check|verify|review|audit)\b/i.test(title) ? 'verifier'
  : 'worker'

/**
 * How well a helper's job fits a step: shared words, and more for a check. A
 * worker never fits a check, nor a checker a piece of work.
 */
const fit = (a: GlanceAgent, title: string, isOther = false): number => {
  const role = stepRole(title)
  const words = wordsOf(title)
  const shared = [...wordsOf(jobOf(a))].filter(word => words.has(word)).length
  // "Check the server logs" can be plain work, when the words clearly agree.
  // It never draws a worker away from another step.
  if (!isOther && role === 'verifier' && a.roles.includes('worker') && shared >= 2) return shared
  if (!a.roles.includes(role)) return -1
  return shared + (role === 'worker' ? 0 : 2)
}

/**
 * Who does a step: the helpers not yet named by an earlier step whose job fits
 * it best, or the main agent. A helper that fits no step counts only when a
 * single step is under way. A step being finished counts only finished helpers.
 */
export const creditFor = (
  s: GlanceSnapshot,
  title: string,
  isFinished: boolean,
): GlanceCredit & { ids: string[] } => {
  const isAlone = s.tasks.filter(t => t.status === 'in_progress').length <= 1
  const others = s.tasks.filter(t => t.status !== 'completed' && t.title !== title)
  const free = s.agents.filter(
    a => !a.isCredited && (a.status === 'done' || (!isFinished && a.status === 'running')),
  )
  const mine = free.filter(a => {
    const here = fit(a, title)
    const elsewhere = Math.max(0, ...others.map(t => fit(a, t.title, true)))
    return here > elsewhere || (here === elsewhere && isAlone)
  })
  if (mine.length === 0) {
    // Helpers worked on several steps at once, and nothing tells them apart.
    const isUnsure = !isAlone && free.some(a => fit(a, title) === 0)
    return { roles: ['worker'], who: isUnsure ? UNSURE : MAIN, helpers: 0, ids: [] }
  }
  return {
    roles: [...new Set(mine.flatMap(a => a.roles))],
    who: [...new Set(mine.map(a => `${a.model} helper`))].join(', '),
    helpers: mine.length,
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
  const put = (roles: readonly GlanceRole[], task: TeamTask, helpers = 1) => {
    // One helper that both checks and judges is one check, not two.
    const isBoth = helpers === 1 && roles.includes('verifier') && roles.includes('judge')
    for (const role of roles) {
      work[role].push(isBoth && role === 'judge' ? { ...task, text: 'Same helper as Checker', who: null } : task)
    }
  }

  const named = new Set<string>()
  for (const t of s.tasks) {
    if (t.status === 'pending') {
      put(['worker'], { state: 'todo', text: t.title, who: null })
    } else if (t.status === 'completed') {
      const by = t.by ?? { roles: ['worker' as const], who: MAIN, helpers: 0 }
      put(by.roles, { state: 'done', text: t.title, who: by.who }, by.helpers)
    } else {
      const { roles, who, helpers, ids } = creditFor(s, t.title, false)
      ids.forEach(id => named.add(id))
      put(roles, { state: isOver ? 'problem' : 'active', text: t.title, who: isOver ? 'not finished' : who }, helpers)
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
    role('Checker', checks(work.verifier), isOver ? 'No separate check detected' : 'Not started'),
    role('Judge', checks(work.judge), isOver ? 'No separate judge detected' : 'Not started'),
    { name: 'Your review', state: isReady ? 'active' : 'todo', tasks: [note(isReady ? 'Ready for you' : 'Not yet')] },
    {
      name: 'Memory',
      state: s.hasSavedMemory ? 'done' : 'todo',
      tasks: [note(s.hasSavedMemory ? 'Lessons saved' : isOver ? 'Nothing saved' : 'Not yet')],
    },
  ]
}
