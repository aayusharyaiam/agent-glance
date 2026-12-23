import { creditFor } from './roles'
import { oneLine } from './words'
import type { GlanceSnapshot, GlanceTask } from '../types'

export type Step = { title: string; isDone: boolean }
type Found = Step & { isBox: boolean }

const LINE = /^\s*(?:[-*+]|\d+[.)])?\s*(?:\[([ xX~\/-])\]|([☐☑☒✅✔✓⬜]))\uFE0F?\s+(.+)$/u

const linesOf = (text: string): Found[] => {
  let fence = ''
  return text.split('\n').flatMap(line => {
    // A code block ends at a fence of its own kind, at least as long.
    const [, marks = '', info = ''] = /^\s*(`{3,}|~{3,})(.*)$/.exec(line) ?? []
    if (marks && !fence) fence = marks
    else if (marks && marks[0] === fence[0] && marks.length >= fence.length && !info.trim()) fence = ''
    const found = fence ? null : LINE.exec(line)
    if (!found) return []
    // "**Find the cause** — it throws when…": the step is the part before the dash.
    const title = oneLine(found[3]!.replace(/[*_`]+/g, '').split(/\s+[—–]\s+|:\s/)[0]!)
    const mark = found[1] ?? found[2] ?? ''
    return title ? [{ title, isDone: /[xX☑☒✅✔✓]/u.test(mark), isBox: !/[✅✔✓]/u.test(mark) }] : []
  })
}

/**
 * The checklist in a reply, if it has one. Some tools have no step list of
 * their own, so agents write theirs out: "- [x] Find the cause" or "☑ Find the
 * cause". Ticks alone ("✅ Tests pass") are usually a summary, not a list.
 */
export const checklistOf = (text: string): Step[] => {
  const lines = linesOf(text)
  return lines.some(line => line.isBox) ? lines.map(({ title, isDone }) => ({ title, isDone })) : []
}

const plain = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Brings the steps in line with what the agent's reply says of them. */
export const followReply = (s: GlanceSnapshot, text: string, at: number): GlanceSnapshot => {
  const lines = linesOf(text)
  const isList = lines.some(line => line.isBox)
  if (lines.length === 0 || (s.tasks.length === 0 && !isList)) return s
  if (s.tasks.length === 0) return follow(s, lines, at)

  const said = new Map(lines.map(line => [plain(line.title), line]))
  const known = new Set(s.tasks.map(t => plain(t.title)))
  const isKnown = lines.some(line => known.has(plain(line.title)))
  const isOver = s.tasks.every(t => t.status === 'completed')
  const doneOf = (steps: readonly { isDone: boolean }[]) => steps.filter(step => step.isDone).length
  const isReworded = lines.length > 1 && doneOf(lines) >= s.tasks.filter(t => t.status === 'completed').length
  // A list as long as the plan is the plan again, perhaps reworded: then what
  // was done is still done. After a finished plan, two open steps or more are
  // the next one.
  const isPlan = isList && (
    (lines.length >= s.tasks.length && (isKnown || isReworded)) ||
    (isOver && !isKnown && lines.length - doneOf(lines) > 1)
  )
  if (isPlan) return follow(s, lines, at)
  if (!isKnown) return s
  // A shorter one speaks only of the steps it names, and may add some.
  const kept = s.tasks.map((t): Step => {
    const line = said.get(plain(t.title))
    return { title: t.title, isDone: line === undefined || !line.isBox ? t.status === 'completed' || line?.isDone === true : line.isDone }
  })
  const added = lines.filter(line => line.isBox && !known.has(plain(line.title)))
  return follow(s, [...kept, ...added], at)
}

const follow = (s: GlanceSnapshot, steps: readonly Step[], at: number): GlanceSnapshot => {
  const left = [...s.tasks]
  const olds = steps.map((step, i) => {
    const byTitle = left.findIndex(t => plain(t.title) === plain(step.title))
    if (byTitle >= 0) return left.splice(byTitle, 1)[0]
    const same = steps.length === s.tasks.length ? left.indexOf(s.tasks[i]!) : -1
    return same >= 0 ? left.splice(same, 1)[0] : undefined
  })
  // Steps ticked together were under way together. All are credited from the
  // same moment, so the last one does not collect what fitted none of them.
  const before: GlanceSnapshot = {
    ...s,
    tasks: steps.map((step, i): GlanceTask => {
      const old = olds[i]
      const isDone = step.isDone && old?.status === 'completed'
      return {
        id: old?.id ?? `${at}:${i}`, title: step.title, doing: step.title, startedAt: null,
        status: isDone ? 'completed' : step.isDone ? 'in_progress' : 'pending', by: isDone ? old.by : null,
      }
    }),
  }
  const named = new Set<string>()
  const tasks = before.tasks.map((t): GlanceTask => {
    if (t.status !== 'in_progress') return t
    const { ids, ...by } = creditFor(before, t.title, true)
    ids.forEach(id => named.add(id))
    return { ...t, status: 'completed', by }
  })
  return { ...s, tasks, agents: s.agents.map(a => (named.has(a.id) ? { ...a, isCredited: true } : a)) }
}
