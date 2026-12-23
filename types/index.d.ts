export type GlanceTask = {
  id: string
  title: string
  doing: string
  status: 'pending' | 'in_progress' | 'completed'
  startedAt: number | null
  /** Who finished it; null until it is finished. */
  by: GlanceCredit | null
}

export type GlanceActivity = {
  id: string
  text: string
  raw: string
  /** False for calls that only manage helpers or guides, which show elsewhere. */
  isWork: boolean
  startedAt: number
  status: 'running' | 'done' | 'failed'
}

export type GlanceRole = 'worker' | 'verifier' | 'judge'

/** The roles a step belongs to, and who did it, as shown. */
export type GlanceCredit = { roles: GlanceRole[]; who: string; helpers: number }

export type GlanceAgent = {
  id: string
  roles: GlanceRole[]
  label: string
  model: string
  status: 'running' | 'done' | 'failed'
  /** True once a finished step has named this helper. */
  isCredited: boolean
}

export type GlanceSnapshot = {
  status: 'idle' | 'working' | 'waiting'
  waitingFor: string | null
  /** Since when the agent has not been working: waiting on the person, or idle. */
  pausedSince: number | null
  /** How the last main turn ended; null while one runs or before the first. */
  ended: 'answer' | 'stopped' | null
  startedAt: number | null
  endedAt: number | null
  tasks: GlanceTask[]
  /** Working time of each finished step, in milliseconds, waits left out. */
  stepTimes: number[]
  activity: GlanceActivity[]
  skills: string[]
  agents: GlanceAgent[]
  hasSavedMemory: boolean
  model: string | null
  /** Tokens written for this request, and how long the model took over them. */
  written: { tokens: number; ms: number }
}

declare module 'claude-code' {
  interface PluginState {
    'agent-glance': {
      snapshot: Shaped<GlanceSnapshot>
      now: number
      hasDetails: boolean
    }
  }
}
