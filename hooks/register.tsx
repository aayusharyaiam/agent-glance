import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { GlanceSnapshot } from '../types'
import { hasTeam, rolesOf, teamRows } from './roles'
import {
  begin, elapsed, EMPTY, endActivity, headline, progress, putTask, putTodos,
  setStatus, speedOf, startActivity, timeLeft,
} from './snapshot'
import { describeMode, describeTool, describeWait, duration, modelName, rawTool, skillName } from './words'

const PANE = 'glance'
const TITLE = "What's happening"
const SLOW_MS = 20_000
const SETTLE_MS = 700

// Change the shape tag when GlanceSnapshot's fields change.
const snapshot = atom({ plugin: 'agent-glance', key: 'snapshot' } as const, EMPTY, { shape: 'snapshot-1' })
const clock = atom({ plugin: 'agent-glance', key: 'now' } as const, 0)
const hasDetails = atom({ plugin: 'agent-glance', key: 'hasDetails' } as const, false)
const mode = { plugin: 'engine', key: 'mode' } as const

const MARK = { done: '✓', active: '▸', todo: '○', problem: '!' } as const
const TASK_STATE = { completed: 'done', in_progress: 'active', pending: 'todo' } as const
const HIDDEN_TOOLS = new Set(['TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet', 'TodoWrite', 'ToolSearch'])

// Helpers and timers submit prompts too; only these come from the person.
const PERSON: ReadonlySet<string> = new Set(['composer', 'bridge', 'sdk'])

const isMemoryFile = (path: unknown) =>
  typeof path === 'string' && /(^|[\\/])MEMORY\.md$/i.test(path)

async function change($: EngineInterface, fn: (s: GlanceSnapshot, at: number) => GlanceSnapshot) {
  const at = await $.clock.now()
  await update($, snapshot, s => fn(s, at))
}

async function openPane($: EngineInterface) {
  const { isPlaced } = await $.ui.open({ id: PANE, title: TITLE })
  return isPlaced
}

export const register: Register = on => {
  let stateCount = 0
  let isNewRequest = false
  let isAnswerDue = false

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'glance',
      description: "Show or hide the What's happening panel",
    })
    if (e.isInteractive) {
      void openPane($)
      // One tick a second, only while there is a running time to show.
      $.clock.every(1000, async () => {
        const s = await read($, snapshot)
        if (s.status === 'idle') return
        const at = await $.clock.now()
        await update($, clock, () => at)
      })
    }
    return next(e)
  })

  on('command.run', { command: 'glance' }, async $ => {
    const open = (await $.ui.panes()).find(pane => pane.id === PANE)
    if (open?.isPlaced) {
      await $.ui.close({ id: PANE })
      return { text: 'Panel hidden. The one-line view above the prompt stays. Type /glance to bring it back.' }
    }
    return (await openPane($))
      ? { text: "What's happening panel opened." }
      : { text: 'There is no room for the panel here, so the one-line view stays above the prompt.' }
  })

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') await update($, snapshot, () => EMPTY)
    return next(e)
  })

  // What the session is doing

  on('prompt.submit', async ($, e, next) => {
    // A prompt typed over a running turn joins it: it is not a new request.
    // It counts once its turn starts: a command such as /glance starts none.
    if (e.turnId === undefined) isNewRequest = PERSON.has(e.origin.kind) && !e.isMeta
    return next(e)
  })

  on('session.state', async ($, e, next) => {
    const mine = ++stateCount
    const at = await $.clock.now()
    const apply = () => update($, snapshot, s => setStatus(s, e.status, e.waitingFor ?? null, at))
    // Between a helper finishing and the agent picking its work up, the session
    // is idle for a moment. Wait, so the panel does not flash "Finished".
    if (e.status === 'idle') {
      $.clock.after(SETTLE_MS, () => (mine === stateCount ? apply() : undefined))
    } else {
      await apply()
    }
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      const isNew = isNewRequest
      isNewRequest = false
      isAnswerDue = false
      await change($, (s, at) =>
        isNew ? begin(s, at) : { ...s, ended: null, endedAt: null, startedAt: s.startedAt ?? at },
      )
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    // Saying no at a permission prompt ends the turn as an 'answer' too, but
    // the model's last word was then a tool request, never an answer.
    const isCut = e.agentId === undefined && isAnswerDue
    const ended = e.reason === 'answer' && !isCut ? 'answer' : 'stopped'
    await change($, s =>
      e.agentId === undefined
        ? { ...s, ended }
        : {
            ...s,
            agents: s.agents.map(a =>
              a.id === e.agentId ? { ...a, status: ended === 'answer' ? 'done' : 'failed' } : a,
            ),
          },
    )
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) return yield* next(e)

    const askedAt = await $.clock.now()
    const answer = yield* next(e)
    isAnswerDue = answer.toolUses.length > 0
    await change($, (s, at) => ({
      ...s,
      model: modelName(answer.usage?.model ?? e.model),
      written: answer.usage
        ? {
            tokens: s.written.tokens + answer.usage.output_tokens,
            ms: s.written.ms + at - askedAt,
          }
        : s.written,
    }))
    return answer
  })

  // What it uses

  on('tool.call', async ($, e, next) => {
    const input = e as unknown as Readonly<Record<string, unknown>>
    const tool = String(e.tool)
    const isMain = e.agentId === undefined
    const id = e.tool_use_id
    const isShown = isMain && !HIDDEN_TOOLS.has(tool)

    if (isShown) {
      await change($, (s, at) =>
        startActivity(s, {
          id, startedAt: at, status: 'running',
          text: describeTool(tool, input), raw: rawTool(tool, input),
        }),
      )
    }
    let ran
    try {
      ran = await next(e)
    } catch (error) {
      if (isShown) await change($, s => endActivity(s, id, true))
      throw error
    }
    const hasFailed = ran.deny !== undefined || ran.isError === true

    await change($, (s, at) => {
      let now = isShown ? endActivity(s, id, hasFailed) : s
      if (hasFailed) return now
      if ((tool === 'Edit' || tool === 'Write') && isMemoryFile(input.file_path)) {
        now = { ...now, hasSavedMemory: true }
      }
      if (!isMain) return now
      if (e.tool === 'TaskCreate') {
        const made = (ran.result as { task?: { id?: string } } | undefined)?.task?.id
        return made === undefined
          ? now
          : putTask(now, made, { title: e.subject, doing: e.activeForm ?? e.subject }, at)
      }
      if (e.tool === 'TaskUpdate') {
        if ((ran.result as { success?: boolean } | undefined)?.success === false) return now
        return putTask(now, e.taskId, { title: e.subject, doing: e.activeForm, status: e.status }, at)
      }
      return e.tool === 'TodoWrite' ? putTodos(now, e.todos, at) : now
    })
    return ran
  })

  on('skill.prompt', async ($, e, next) => {
    const name = skillName(e.skill)
    await change($, s => ({ ...s, skills: [...s.skills.filter(one => one !== name), name] }))
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    const started = await next(e)
    const id = started.deny === undefined ? started.agentId : undefined
    if (id !== undefined && started.deny === undefined) {
      const model = modelName(started.model)
      await change($, s => ({
        ...s,
        agents: [
          ...s.agents.filter(a => a.id !== id),
          { id, roles: rolesOf(e.description), label: e.description, model, status: 'running' },
        ],
      }))
    }
    return started
  })

  // Drawing

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const s = await read($, snapshot)
    const now = Math.max(await read($, clock), s.startedAt ?? 0)
    const isTechnical = await read($, hasDetails)
    const allowed = describeMode(await $.state.get(mode).then(got => got.value))
    const { done, total, current } = progress(s)
    const running = s.activity.findLast(a => a.status === 'running')
    const left = timeLeft(s)
    const speed = speedOf(s)
    const title = headline(s)
    const tone = s.status === 'waiting' ? 'warning' : s.status === 'working' ? 'claude' : undefined

    // Keep the current step in view when the list is long.
    const at = Math.max(0, s.tasks.findIndex(t => t.status !== 'completed'))
    const from = Math.max(0, Math.min(at - 2, total - 7))
    const recent = s.activity.slice(isTechnical ? -8 : -4)

    const row = (label: string, value: string, color?: 'warning') => (
      <Box flexDirection="row" gap={1}>
        <Box width={11} flexShrink={0}><Text dimColor>{label}</Text></Box>
        <Text color={color}>{value}</Text>
      </Box>
    )

    return (
      <Box flexDirection="column" gap={1} paddingX={1}>
        <Text dimColor>{TITLE}</Text>
        <Box flexDirection="column">
          <Text bold color={tone}>{s.status === 'idle' ? '' : '● '}{title}</Text>
          {s.status === 'waiting' && <Text>{describeWait(s.waitingFor)}</Text>}
          {s.status === 'working' && running && running.text !== title && (
            <Text dimColor>{running.text}</Text>
          )}
          {s.status === 'working' && running && now - running.startedAt > SLOW_MS && (
            <Text dimColor>Still going, {duration(now - running.startedAt)} on this</Text>
          )}
        </Box>

        {total > 0 && (
          <Box flexDirection="column">
            <Text bold>{done === total ? `All ${total} steps done` : `Step ${current} of ${total}`}</Text>
            {from > 0 && <Text dimColor>  {from} earlier</Text>}
            {s.tasks.slice(from, from + 7).map(t => (
              <Text dimColor={t.status === 'pending'} color={t.status === 'in_progress' ? 'claude' : undefined}>
                {MARK[TASK_STATE[t.status]]} {t.title}
              </Text>
            ))}
            {total > from + 7 && <Text dimColor>  {total - from - 7} more</Text>}
          </Box>
        )}

        {hasTeam(s) && (
          <Box flexDirection="column">
            <Text bold>Team</Text>
            {teamRows(s).map(r => (
              <Box flexDirection="row" gap={1}>
                <Box width={13} flexShrink={0}>
                  <Text
                    dimColor={r.state === 'todo'}
                    color={r.state === 'active' ? 'claude' : r.state === 'problem' ? 'warning' : undefined}
                  >
                    {MARK[r.state]} {r.name}
                  </Text>
                </Box>
                <Text dimColor>{r.note}</Text>
              </Box>
            ))}
          </Box>
        )}

        {recent.length > 0 && (total === 0 || isTechnical) && (
          <Box flexDirection="column">
            <Text bold>{isTechnical ? 'Technical details' : 'Just now'}</Text>
            {recent.map(a => (
              <Text dimColor={a.status === 'done'} color={a.status === 'failed' ? 'warning' : undefined} wrap="truncate-end">
                {a.status === 'done' ? '✓' : a.status === 'failed' ? '!' : '▸'} {isTechnical ? a.raw : a.text}
              </Text>
            ))}
          </Box>
        )}

        <Box flexDirection="column">
          {s.skills.length > 0 && row('Following', s.skills.slice(-3).join(', '))}
          {row('Permission', allowed.text, allowed.isRisky ? 'warning' : undefined)}
          {s.model !== null && row('AI model', s.model)}
          {s.startedAt !== null && row('Time', elapsed(s, now) ?? '')}
          {left !== null && row('Time left', `${left} (a guess)`)}
          {speed !== null && row('Speed', `about ${speed} tokens a second`)}
        </Box>

        <Button
          key="details"
          label={isTechnical ? 'Hide technical details' : 'Show technical details'}
          onPress={() => update($, hasDetails, is => !is)}
        />
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const s = await read($, snapshot)
    if (e.props.hasSurvey || s.status === 'idle') return next(e)
    // Asked at each drawing, as a resize or another pane's tab can hide the panel.
    const pane = (await $.ui.panes()).find(one => one.id === PANE)
    if (pane?.isPlaced && pane.isShown) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const now = Math.max(await read($, clock), s.startedAt ?? 0)
    const { total, current } = progress(s)
    const parts = [
      s.status === 'waiting' ? `Needs you: ${describeWait(s.waitingFor)}` : headline(s),
      total > 0 ? `step ${current} of ${total}` : null,
      elapsed(s, now),
      s.model,
    ].filter(part => part !== null)

    return (
      <Box>
        <Text color={s.status === 'waiting' ? 'warning' : undefined} wrap="truncate-end">
          ● {parts.join('  ·  ')}
        </Text>
      </Box>
    )
  })
}
