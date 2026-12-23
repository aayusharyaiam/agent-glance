import type { GlanceActivity, GlanceSnapshot, GlanceTask } from '../types'
import { creditFor } from './roles'
import { duration, oneLine } from './words'

const KEPT_ACTIVITY = 40

export const EMPTY: GlanceSnapshot = {
  status: 'idle', waitingFor: null, pausedSince: null, ended: null,
  startedAt: null, endedAt: null, tasks: [], stepTimes: [], activity: [],
  skills: [], agents: [], hasSavedMemory: false, model: null, written: { tokens: 0, ms: 0 },
}

/** A new request: keep what is unfinished, clear what belongs to the last one. */
export const begin = (s: GlanceSnapshot, at: number): GlanceSnapshot => {
  const isUnfinished = s.tasks.some(t => t.status !== 'completed')
  return {
    ...EMPTY,
    status: s.status, waitingFor: s.waitingFor, pausedSince: s.pausedSince,
    model: s.model, startedAt: at,
    tasks: isUnfinished ? s.tasks : [],
    stepTimes: isUnfinished ? s.stepTimes : [],
    agents: s.agents.filter(a => a.status === 'running'),
  }
}

export const setStatus = (
  s: GlanceSnapshot,
  status: 'busy' | 'waiting' | 'idle',
  waitingFor: string | null,
  at: number,
): GlanceSnapshot => {
  // Time spent waiting on the person, or idle, is not time the step took.
  const waited = s.pausedSince !== null && status === 'busy' ? at - s.pausedSince : 0
  return {
    ...s,
    status: status === 'busy' ? 'working' : status,
    waitingFor: status === 'waiting' ? waitingFor : null,
    pausedSince: status === 'busy' ? null : (s.pausedSince ?? at),
    endedAt: status === 'idle' ? (s.endedAt ?? at) : null,
    tasks: waited
      ? s.tasks.map(t => (t.startedAt === null ? t : { ...t, startedAt: t.startedAt + waited }))
      : s.tasks,
    // Nothing runs in an idle session: what still says so was interrupted.
    ...(status === 'idle' && {
      activity: s.activity.map(a => (a.status === 'running' ? { ...a, status: 'failed' as const } : a)),
      agents: s.agents.map(a => (a.status === 'running' ? { ...a, status: 'failed' as const } : a)),
    }),
  }
}

export const startActivity = (s: GlanceSnapshot, one: GlanceActivity): GlanceSnapshot => ({
  ...s,
  activity: [...s.activity, one].slice(-KEPT_ACTIVITY),
})

export const endActivity = (s: GlanceSnapshot, id: string, hasFailed: boolean): GlanceSnapshot => ({
  ...s,
  activity: s.activity.map(a =>
    a.id === id ? { ...a, status: hasFailed ? 'failed' : 'done' } : a,
  ),
})

export const putTask = (
  s: GlanceSnapshot,
  id: string,
  change: { title?: string; doing?: string; status?: GlanceTask['status'] | 'deleted' },
  at: number,
): GlanceSnapshot => {
  if (change.status === 'deleted') return { ...s, tasks: s.tasks.filter(t => t.id !== id) }
  const old = s.tasks.find(t => t.id === id)
  const status = change.status ?? old?.status ?? 'pending'
  const title = oneLine(change.title ?? old?.title ?? 'A step')
  const isDone = status === 'completed'
  const credit = isDone && old?.status !== 'completed' ? creditFor(s, title, true) : null
  const task: GlanceTask = {
    id, title, status,
    doing: oneLine(change.doing ?? old?.doing ?? title),
    startedAt: status === 'in_progress' ? (old?.startedAt ?? at) : null,
    by: isDone ? (credit ? { roles: credit.roles, who: credit.who, helpers: credit.helpers } : (old?.by ?? null)) : null,
  }
  const hasJustEnded = isDone && old?.startedAt != null
  return {
    ...s,
    tasks: old ? s.tasks.map(t => (t.id === id ? task : t)) : [...s.tasks, task],
    agents: credit ? s.agents.map(a => (credit.ids.includes(a.id) ? { ...a, isCredited: true } : a)) : s.agents,
    stepTimes: hasJustEnded ? [...s.stepTimes, Math.max(0, at - old.startedAt!)] : s.stepTimes,
  }
}

/** The older TodoWrite tool sends its whole list each time, with no ids. */
export const putTodos = (
  s: GlanceSnapshot,
  todos: readonly { content: string; activeForm: string; status: GlanceTask['status'] }[],
  at: number,
): GlanceSnapshot => {
  const ids = todos.map((t, i) => `${i}:${t.content}`)
  const kept = { ...s, tasks: s.tasks.filter(t => ids.includes(t.id)) }
  return todos.reduce(
    (now, t, i) => putTask(now, ids[i]!, { title: t.content, doing: t.activeForm, status: t.status }, at),
    kept,
  )
}

export const progress = (s: GlanceSnapshot) => {
  const done = s.tasks.filter(t => t.status === 'completed').length
  return { done, total: s.tasks.length, current: Math.min(done + 1, s.tasks.length) }
}

/**
 * A rough range from this request's own finished steps, or null when there is
 * too little to go on. Steps differ in size, so it is never a single figure.
 */
export const timeLeft = (s: GlanceSnapshot): string | null => {
  const { done, total } = progress(s)
  if (s.status === 'idle' || total === done || s.stepTimes.length < 2) return null
  const sorted = [...s.stepTimes].sort((a, b) => a - b)
  const middle = sorted[Math.floor((sorted.length - 1) / 2)]!
  const minutes = (ms: number) => ms / 60_000
  const low = Math.max(1, Math.floor(minutes(middle * (total - done) * 0.6)))
  const high = Math.ceil(minutes(middle * (total - done) * 1.8))
  if (high <= 1) return 'maybe a minute'
  return `maybe ${low}–${Math.max(high, low + 1)} min`
}

export const elapsed = (s: GlanceSnapshot, now: number): string | null =>
  s.startedAt === null ? null : duration((s.endedAt ?? Math.max(now, s.startedAt)) - s.startedAt)

/**
 * Tokens a second over the whole request, from asking the model to the end of
 * its answer. Text arrives in bursts, so timing one burst reads far too fast.
 * Null while there is too little to measure.
 */
export const speedOf = ({ written: { tokens, ms } }: GlanceSnapshot): number | null =>
  tokens < 20 || ms < 250 ? null : Math.round((tokens * 1000) / ms)

export const headline = (s: GlanceSnapshot): string => {
  if (s.status === 'waiting') return 'Needs you'
  if (s.status === 'idle') {
    if (s.ended === null) return 'Ready when you are'
    if (s.ended === 'stopped') return 'Stopped before finishing'
    const isAllDone = s.tasks.every(t => t.status === 'completed')
    return isAllDone ? 'Finished, ready for you' : 'Your turn, some steps are still open'
  }
  return 'Working'
}
