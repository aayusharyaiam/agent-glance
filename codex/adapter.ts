// Turns Codex's own session record (one JSON object a line) into the snapshot
// the footer draws. The record is only read, never written.
import { followReply } from '../core/checklist'
import { rolesOf } from '../core/roles'
import { EMPTY } from '../core/snapshot'
import { describeTool, oneLine } from '../core/words'
import type { GlanceActivity, GlanceAgent, GlanceSnapshot } from '../types'

type Fields = Readonly<Record<string, unknown>>
const record = (value: unknown): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Fields) : {}
const text = (value: unknown): string => (typeof value === 'string' ? value : '')

const MAX_ACTIVITY = 40
const isMemoryFile = (path: string) => /(^|[\\/])MEMORY\.md$/i.test(path)

/** "gpt-6.1-sol" as people write it: "GPT-6.1 Sol". */
export const codexModel = (id: string): string =>
  oneLine(id.replace(/^gpt-/i, 'GPT-').replace(/-([a-z])/g, (_, letter: string) => ` ${letter.toUpperCase()}`)) || 'AI'

/** The command a script runs, when it plainly runs one. */
const commandIn = (script: string) => /\bcmd\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(script)?.[1]

const add = (s: GlanceSnapshot, one: GlanceActivity): GlanceSnapshot => ({
  ...s, activity: [...s.activity.filter(a => a.id !== one.id), one].slice(-MAX_ACTIVITY),
})

const STATUS: Readonly<Record<string, GlanceActivity['status']>> = {
  failed: 'failed', declined: 'failed', in_progress: 'running', inProgress: 'running',
}

const withItem = (s: GlanceSnapshot, item: Fields, at: number): GlanceSnapshot => {
  const id = text(item.id)
  const status = Object.hasOwn(STATUS, text(item.status)) ? STATUS[text(item.status)]! : 'done'
  const work = (words: string, raw: string) =>
    add(s, { id, text: words, raw: oneLine(raw), isWork: true, startedAt: at, status })

  switch (item.type) {
    case 'AgentMessage': {
      const parts = Array.isArray(item.content) ? item.content.map(part => text(record(part).text)) : []
      return followReply(s, parts.join('\n'), at)
    }
    case 'CommandExecution': {
      const parsed = Array.isArray(item.parsed_cmd) ? text(record(item.parsed_cmd[0]).cmd) : ''
      const command = parsed || (Array.isArray(item.command) ? text(item.command.at(-1)) : text(item.command))
      return work(describeTool('Bash', { command }), command)
    }
    case 'FileChange': {
      const paths = Object.keys(record(item.changes))
      const next = work(
        paths.length === 1 ? describeTool('Edit', { file_path: paths[0] }) : `Editing ${paths.length} files`,
        paths.join(', '),
      )
      return { ...next, hasSavedMemory: s.hasSavedMemory || (status === 'done' && paths.some(isMemoryFile)) }
    }
    case 'McpToolCall':
      return work(`Using ${oneLine(text(item.server).replace(/[-_]+/g, ' ')) || 'a connected app'}`, text(item.tool))
    case 'SubAgentActivity': {
      const path = text(item.agent_path)
      if (path === '' || path === '/root') return s
      // Codex keeps a helper's instructions private: its name is all there is.
      const label = oneLine((path.split('/').pop() ?? '').replace(/[_-]+/g, ' '))
      const old = s.agents.find(a => a.id === path)
      const kind = text(item.kind)
      const agent: GlanceAgent = {
        id: path, label, roles: old?.roles ?? rolesOf(label),
        model: text(item.model) ? codexModel(text(item.model)) : (old?.model ?? 'AI'),
        status:
          kind === 'completed' ? 'done'
          : /fail|error|interrupt|abort|clos/i.test(kind) ? 'failed'
          : kind === 'started' ? 'running'
          : (old?.status ?? 'running'),
        // One given more work after its step was finished can be named again.
        isCredited: kind === 'started' ? false : (old?.isCredited ?? false),
      }
      return { ...s, agents: old ? s.agents.map(a => (a.id === path ? agent : a)) : [...s.agents, agent] }
    }
  }
  return s
}

/** Reads one more line of the record. A line it does not know changes nothing. */
export const readLine = (s: GlanceSnapshot, line: string): GlanceSnapshot => {
  let entry: Fields
  try {
    entry = record(JSON.parse(line))
  } catch {
    return s
  }
  const payload = record(entry.payload)
  const at = Date.parse(text(entry.timestamp)) || (s.startedAt ?? 0)

  switch (payload.type) {
    case 'task_started': {
      const trigger = record(payload.turn_attribution).turn_trigger
      const isNew = s.startedAt === null || trigger === undefined || trigger === 'user'
      const base = isNew
        ? { ...EMPTY, startedAt: at }
        : s
      return { ...base, model: s.model, status: 'working', ended: null, endedAt: null }
    }
    case 'task_complete':
    case 'turn_aborted':
      return {
        ...s, status: 'idle', endedAt: at, ended: payload.type === 'task_complete' ? 'answer' : 'stopped',
        activity: s.activity.map(a => (a.status === 'running' ? { ...a, status: 'failed' } : a)),
      }
    case 'item_completed':
      return withItem(s, record(payload.item), at)
    case 'custom_tool_call': {
      const command = commandIn(text(payload.input))
      return add(s, {
        id: `call:${text(payload.call_id)}`, isWork: true, startedAt: at, status: 'running', raw: '',
        text: command === undefined ? 'Running a small script' : describeTool('Bash', { command }),
      })
    }
    case 'custom_tool_call_output':
      // What the call did is recorded as items of its own.
      return { ...s, activity: s.activity.filter(a => a.id !== `call:${text(payload.call_id)}`) }
  }
  if (entry.type === 'turn_context' && text(payload.model)) return { ...s, model: codexModel(text(payload.model)) }
  return s
}

// Codex does not always record how a helper ended. One not heard of this long
// after the turn is taken to have stopped.
const LOST_MS = 10 * 60_000

/** The record with what only Codex's own footer state knows. */
export const snapshotNow = (s: GlanceSnapshot, runState: string | undefined, now: number): GlanceSnapshot => {
  if (s.startedAt === null) return s
  if (runState === 'waiting') return { ...s, status: 'waiting', waitingFor: 'permission prompt', ended: null, endedAt: null }
  const isWorking = s.status === 'working' || s.agents.some(a => a.status === 'running')
  if (!isWorking) return s
  if (s.status === 'idle' && s.endedAt !== null && now - s.endedAt > LOST_MS) {
    return { ...s, agents: s.agents.map(a => (a.status === 'running' ? { ...a, status: 'failed' } : a)) }
  }
  const open = s.tasks.find(t => t.status === 'pending')
  return {
    ...s, status: 'working', ended: null, endedAt: null,
    tasks: s.tasks.map(t => (t === open ? { ...t, status: 'in_progress' } : t)),
  }
}
