// Turns OpenCode's own session records into the snapshot the panel draws.
// Nothing is kept: every drawing starts again from what OpenCode has stored.
import { rolesOf } from '../core/roles'
import { EMPTY, putTask } from '../core/snapshot'
import { describeTool, modelName, oneLine, rawTool, skillName } from '../core/words'
import type { GlanceActivity, GlanceAgent, GlanceSnapshot, GlanceTask } from '../types'

type Input = Readonly<Record<string, unknown>>
type Call = { tool: string; input?: unknown }

// The parts of OpenCode's records that are read, so a test needs no OpenCode.
export type Message = {
  id: string
  type: string
  time: { created: number; completed?: number }
  outcome?: string
  name?: string
  metadata?: Readonly<Record<string, unknown>>
  model?: { id: string; providerID: string }
  tokens?: { output: number; reasoning: number }
  content?: readonly unknown[]
}
type Tool = {
  type: 'tool'
  id: string
  name: string
  state: { status: string; input?: unknown; metadata?: Readonly<Record<string, unknown>> }
  time: { created: number; ran?: number }
}
export type Child = {
  isRunning: boolean
  outcome?: string
  model?: { id: string; providerID: string }
}
export type Source = {
  messages: readonly Message[]
  isRunning: boolean
  /** Permission requests and questions open now, in this session or a helper's. */
  asks: { permissions: number; questions: number }
  childOf: (sessionID: string) => Child | undefined
  nameOf: (model: { id: string; providerID: string }) => string | undefined
}

const record = (value: unknown): Input =>
  typeof value === 'object' && value !== null ? (value as Input) : {}

const NAMES: Readonly<Record<string, string>> = {
  shell: 'Bash', bash: 'Bash', read: 'Read', edit: 'Edit', write: 'Write', glob: 'Glob', grep: 'Grep',
  webfetch: 'WebFetch', websearch: 'WebSearch', skill: 'Skill', subagent: 'Agent', question: 'AskUserQuestion',
}

/** OpenCode's name and input for a tool, as the shared wording knows them. */
const shared = (name: string, input: Input): [string, Input] => [
  Object.hasOwn(NAMES, name) ? NAMES[name]! : name,
  { ...input, file_path: input.path ?? input.filePath, skill: input.skill ?? input.name ?? input.id },
]

const isTool = (part: unknown): part is Tool => record(part).type === 'tool'

/** `execute` runs a script that calls other tools: say what those are. */
const callsOf = (tool: Tool): Call[] => {
  const calls = tool.name === 'execute' ? record(tool.state.metadata).toolCalls : undefined
  return Array.isArray(calls) ? calls.map(call => ({ tool: String(record(call).tool), input: record(call).input })) : []
}

const describe = (name: string, input: Input): string => {
  if (name === 'search') return 'Looking for the right tool'
  if (name === 'execute') return 'Running a small script'
  if (name === 'patch' || name === 'apply_patch') return 'Editing files'
  const server = /^([^.]+)\.(.+)$/.exec(name)?.[1]
  return server ? `Using ${oneLine(server.replace(/[-_]+/g, ' '))}` : describeTool(...shared(name, input))
}

const textOf = (tool: Tool): string => {
  const calls = callsOf(tool)
  return calls.length > 0
    ? [...new Set(calls.map(call => describe(call.tool, record(call.input))))].join(', ')
    : describe(tool.name, record(tool.state.input))
}

const STATUS: Readonly<Record<string, GlanceActivity['status']>> = { completed: 'done', error: 'failed' }
const NOT_WORK = new Set(['subagent', 'skill', 'question'])

type Step = { title: string; isDone: boolean }

/**
 * The checklist in a reply, if it has one. OpenCode has no step list of its
 * own, so agents write theirs out: "- [x] Find the cause" or "☑ Find the cause".
 */
export const checklistOf = (text: string): Step[] =>
  text.split('\n').flatMap(line => {
    const found = /^\s*(?:[-*+]|\d+[.)])?\s*(?:\[([ xX~\/-])\]|([☐☑☒✅✔✓⬜]))\uFE0F?\s+(.+)$/u.exec(line)
    if (!found) return []
    // "**Find the cause** — it throws when…": the step is the part before the dash.
    const title = oneLine(found[3]!.replace(/[*_`]+/g, '').split(/\s+[—–]\s+|:\s/)[0]!)
    return title ? [{ title, isDone: /[xX☑☒✅✔✓]/u.test(found[1] ?? found[2] ?? '') }] : []
  })

const plain = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Brings the steps in line with the checklist the agent wrote last. */
const follow = (s: GlanceSnapshot, steps: readonly Step[], at: number): GlanceSnapshot => {
  const left = [...s.tasks]
  const olds = steps.map((step, i) => {
    const byTitle = left.findIndex(t => plain(t.title) === plain(step.title))
    if (byTitle >= 0) return left.splice(byTitle, 1)[0]
    const same = steps.length === s.tasks.length ? left.indexOf(s.tasks[i]!) : -1
    return same >= 0 ? left.splice(same, 1)[0] : undefined
  })
  const base = { ...s, tasks: olds.filter(t => t !== undefined) as GlanceTask[] }
  const next = steps.reduce((now, step, i) => {
    const status = step.isDone ? 'completed' as const : 'pending' as const
    return putTask(now, olds[i]?.id ?? `${at}:${i}`, { title: step.title, doing: step.title, status }, at)
  }, base)
  // Keep the agent's own order.
  const order = new Map(steps.map((step, i) => [plain(step.title), i]))
  return { ...next, tasks: [...next.tasks].sort((a, b) => order.get(plain(a.title))! - order.get(plain(b.title))!) }
}

const isMemorySave = (name: string, input: Input) =>
  (name === 'edit' || name === 'write') && /(^|[\\/])MEMORY\.md$/i.test(String(input.path ?? input.filePath ?? ''))

/**
 * Where the current request starts: the last thing the person wrote while the
 * session was at rest. Writing during the work joins the request under way.
 */
const requestStart = (messages: readonly Message[]): number => {
  let start = -1
  let isResting = true
  messages.forEach((m, i) => {
    if (m.type === 'user' && isResting) start = i
    if (m.type === 'idle') isResting = true
    else if (m.type === 'user' || m.type === 'assistant') isResting = false
  })
  return start
}

export const snapshotOf = (source: Source): GlanceSnapshot => {
  const messages = [...source.messages].sort((a, b) => a.time.created - b.time.created || (a.id < b.id ? -1 : 1))
  const from = requestStart(messages)
  if (from < 0) return EMPTY
  const mine = messages.slice(from)
  const nameOf = (model: { id: string; providerID: string } | undefined) =>
    model === undefined ? 'AI' : modelName(source.nameOf(model) ?? model.id)

  const activity: GlanceActivity[] = []
  // Followed as it happened, so each step names the helpers done by then.
  let story: GlanceSnapshot = EMPTY
  const finals = new Map<string, GlanceAgent['status']>()
  const skills: string[] = []
  const written = { tokens: 0, ms: 0 }
  let hasSavedMemory = false
  let model: string | null = null

  for (const m of mine) {
    const back = m.type === 'synthetic' ? record(m.metadata).childID : undefined
    if (typeof back === 'string') {
      story = {
        ...story,
        agents: story.agents.map(a => (a.id === back ? { ...a, status: finals.get(back) ?? 'done' } : a)),
      }
    }
    if (m.type === 'skill' && m.name) skills.push(skillName(m.name))
    if (m.type !== 'assistant') continue
    if (m.model) model = nameOf(m.model)
    if (m.tokens && m.time.completed !== undefined) {
      written.tokens += m.tokens.output + m.tokens.reasoning
      written.ms += m.time.completed - m.time.created
    }
    for (const part of m.content ?? []) {
      const { type, text } = record(part)
      const steps = type === 'text' && typeof text === 'string' ? checklistOf(text) : []
      if (steps.length > 0) story = follow(story, steps, m.time.created)
    }
    for (const tool of (m.content ?? []).filter(isTool)) {
      const input = record(tool.state.input)
      const status = STATUS[tool.state.status] ?? 'running'
      if (tool.name === 'skill') skills.push(skillName(String(input.name ?? input.skill ?? input.id ?? 'a guide')))
      if (tool.name === 'subagent') {
        const id = record(tool.state.metadata).sessionID
        const child = typeof id === 'string' ? source.childOf(id) : undefined
        const label = String(input.description ?? '')
        const key = typeof id === 'string' ? id : tool.id
        const final: GlanceAgent['status'] =
            status === 'failed' ? 'failed'
            : child === undefined || child.isRunning ? 'running'
            : child.outcome === 'succeeded' ? 'done'
            : child.outcome === undefined ? 'running'
            : 'failed'
        finals.set(key, final)
        const agent: GlanceAgent = {
          id: key, label, isCredited: false, model: nameOf(child?.model ?? m.model),
          roles: rolesOf(label, String(input.agent ?? '')),
          // One waited for is done with its call; one in the background reports later.
          status: record(tool.state.metadata).status === 'running' ? 'running' : final,
        }
        story = { ...story, agents: [...story.agents.filter(a => a.id !== key), agent] }
      }
      const calls = callsOf(tool)
      hasSavedMemory ||= status === 'done' &&
        (isMemorySave(tool.name, input) || calls.some(call => isMemorySave(call.tool, record(call.input))))
      const [name, known] = shared(tool.name, input)
      activity.push({
        id: tool.id,
        text: textOf(tool),
        raw: calls.length > 0
          ? calls.map(call => rawTool(...shared(call.tool, record(call.input)))).join(', ')
          : rawTool(name, known),
        isWork: !NOT_WORK.has(tool.name) && !(calls.length > 0 && calls.every(call => call.tool === 'search')),
        startedAt: tool.time.ran ?? tool.time.created,
        status,
      })
    }
  }

  const agents = story.agents.map(a => ({ ...a, status: finals.get(a.id) ?? a.status }))
  const last = mine.findLast(m => m.type === 'idle')
  const isWorking = source.isRunning || agents.some(a => a.status === 'running')
  const isWaiting = source.asks.permissions + source.asks.questions > 0
  const isAtRest = !isWorking && !isWaiting
  // A checklist does not mark the step under way: it is the first one open.
  const open = isAtRest ? undefined : story.tasks.find(t => t.status === 'pending')
  return {
    ...EMPTY,
    status: isWaiting ? 'waiting' : isWorking ? 'working' : 'idle',
    waitingFor: isWaiting ? (source.asks.permissions > 0 ? 'permission prompt' : 'input needed') : null,
    ended: isAtRest && last ? (last.outcome === 'succeeded' ? 'answer' : 'stopped') : null,
    startedAt: mine[0]!.time.created,
    endedAt: isAtRest && last ? last.time.created : null,
    // Nothing runs in a session at rest: what still says so was interrupted.
    activity: isAtRest ? activity.map(a => (a.status === 'running' ? { ...a, status: 'failed' } : a)) : activity,
    agents,
    tasks: story.tasks.map(t => (t === open ? { ...t, status: 'in_progress' } : t)),
    skills: [...new Set(skills)],
    hasSavedMemory,
    model,
    written,
  }
}
