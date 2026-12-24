import { teamOf } from '../core/roles'
import type { NodeState } from '../core/roles'
import { elapsed, headline, progress } from '../core/snapshot'
import { MARK } from '../core/tree'
import type { GlanceSnapshot } from '../types'

type Color = 'accent' | 'green' | 'yellow'
export type Node = string | { type: string; props?: Readonly<Record<string, unknown>>; children: Node[] }

const COLOR: Readonly<Partial<Record<NodeState, Color>>> = { active: 'accent', done: 'green', problem: 'yellow' }
const line = (words: string, color?: Color, weight?: 'bold'): Node => ({
  type: 'text', props: { maxLines: 1, ...(color && { color }), ...(weight && { weight }) }, children: [words],
})

// One row, so a long task keeps its first whole words.
const MOST_WORDS = 64
const brief = (words: string): string => {
  if ([...words].length <= MOST_WORDS) return words
  const cut = [...words].slice(0, MOST_WORDS + 1).join('')
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), 0)).trim() || [...words].slice(0, MOST_WORDS).join('')
}

/** Codex draws at most three rows: how it stands, the six roles, and the task under way. */
export const footerOf = (s: GlanceSnapshot, now: number): Node | null => {
  if (s.startedAt === null) return null
  const roles = teamOf(s)
  const { total, current } = progress(s)
  const facts = [
    `${s.status === 'idle' ? '' : '● '}${headline(s)}`,
    total > 0 ? (s.status === 'idle' ? `${progress(s).done} of ${total} steps done` : `step ${current} of ${total}`) : null,
    elapsed(s, now),
    s.model,
  ].filter(fact => fact !== null)

  const tasks = roles.flatMap(role => role.tasks.filter(task => task.who !== null).map(task => ({ ...task, role: role.name })))
  const shown = tasks.filter(task => task.state === 'active')
  const last = shown.length > 0 ? shown.slice(0, 1) : tasks.slice(-1)
  const isUnchecked = s.status === 'idle' && !s.agents.some(a => a.roles.includes('verifier'))
  const words = last.map(task => `${MARK[task.state]} ${brief(task.text)} (${brief(task.who ?? '')})`)
  if (shown.length > 1) words.push(`${shown.length - 1} more under way`)
  if (isUnchecked) words.push('No separate check detected')

  return {
    type: 'col', props: { gap: 0 },
    children: [
      line(facts.join(' · '), s.status === 'waiting' ? 'yellow' : s.status === 'working' ? 'accent' : undefined, 'bold'),
      {
        type: 'row', props: { gap: 2, wrap: 'nowrap' },
        children: roles.map(role => line(`${MARK[role.state]} ${role.name}`, COLOR[role.state])),
      },
      line(words.join(' · ') || 'Getting started'),
    ],
  }
}
