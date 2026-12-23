import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const PANE = {
  plugin: 'agent-glance', component: 'Pane', requestId: 'glance',
  props: {
    title: "What's happening", isFocused: false, bodyColumns: 48, placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 }, view: {},
  },
} as const

const engine = (on: On, pane = { isPlaced: true, isShown: true }) => {
  const clock = mock.clock(on, { now: 1_000 })
  on('command.register', () => ({ value: { command: 'glance' } }))
  on('ui.open', () => ({ value: pane.isPlaced ? { isPlaced: true } : { isPlaced: false, reason: 'narrow' } }))
  on('ui.panes', () => ({ value: [{ id: 'glance', title: '', ...pane }] as never }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: 'agent-1' }))
  return clock
}
const START = { cwd: '/', surface: 'terminal', isInteractive: true } as const

test('steps, tools and waiting reach the panel on every surface', async ($, on) => {
  engine(on)
  on('tool.call', { tool: 'TaskCreate' }, () => ({ result: { task: { id: '1', subject: 'Test the fix' } } }))
  on('tool.call', { tool: 'TaskUpdate' }, () => ({ result: { success: true, taskId: '1', updatedFields: [] } }))
  on('tool.call', { tool: 'Bash' }, () => ({ result: {} as never }))

  await $.session.start(START)
  await $.prompt.submit({ text: 'fix it', wait: false, origin: { kind: 'composer' } })
  await $.turn.start({ text: 'fix it', turnId: 't' })
  await $.session.state({ status: 'busy' })
  await $.tool.call({ tool: 'TaskCreate', subject: 'Test the fix', description: '', activeForm: 'Testing the fix' })
  await $.tool.call({ tool: 'TaskUpdate', taskId: '1', status: 'in_progress' })
  await $.tool.call({ tool: 'Bash', command: 'npm test' })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /Test the fix/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Step 1 of 1/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /▸ Workers/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /main agent/ })).toBeDefined()
    await ui.unmount()
  }

  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /Needs you/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /needs your permission/ })).toBeDefined()

  expect(await ui.find({ type: 'Text', text: /Bash: npm test/ })).toBeUndefined()
  await ui.press({ key: 'details' })
  expect(await ui.find({ type: 'Text', text: /Bash: npm test/ })).toBeDefined()
  await ui.unmount()
})

test('a labelled helper shows the team', async ($, on) => {
  engine(on)
  await $.session.start(START)
  await $.turn.start({ text: 'go', turnId: 't' })
  await $.session.state({ status: 'busy' })
  await $.agent.spawn({
    tool_use_id: 't', prompt: 'p', description: 'Verifier: check login', subagentType: 'general-purpose',
    provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-6', background: true, fork: false,
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /▸ Checker/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Haiku 5.5 helper/ })).toBeDefined()
  await ui.unmount()
})

test('a failing or refused tool is passed through unchanged', async ($, on) => {
  engine(on)
  on('tool.call', { tool: 'Bash' }, () => ({ deny: 'no' }))
  await $.session.start(START)
  await $.turn.start({ text: 'go', turnId: 't' })
  expect((await $.tool.call({ tool: 'Bash', command: 'ls' })).deny).toBe('no')
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /Looking through files/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /did not work/ })).toBeDefined()
  await ui.unmount()
})

test('a helper reporting back is not a new request', async ($, on) => {
  engine(on)
  on('tool.call', { tool: 'TaskCreate' }, () => ({ result: { task: { id: '1', subject: 'Only step' } } }))
  on('tool.call', { tool: 'TaskUpdate' }, () => ({ result: { success: true, taskId: '1', updatedFields: [] } }))
  await $.session.start(START)
  await $.tool.call({ tool: 'TaskCreate', subject: 'Only step', description: '' })
  await $.tool.call({ tool: 'TaskUpdate', taskId: '1', status: 'completed' })
  await $.prompt.submit({ text: 'done', wait: false, origin: { kind: 'task-notification' } })
  await $.turn.start({ text: 'done', turnId: 't1' })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /All 1 steps done/ })).toBeDefined()
  await $.prompt.submit({ text: 'next', wait: false, origin: { kind: 'composer' } })
  // A command such as /glance starts no turn, so nothing is cleared yet.
  expect(await ui.find({ type: 'Text', text: /All 1 steps done/ })).toBeDefined()
  await $.turn.start({ text: 'next', turnId: 't2' })
  expect(await ui.find({ type: 'Text', text: /All 1 steps done/ })).toBeUndefined()
  await ui.unmount()
})

test('a short idle gap between helpers does not flash Finished', async ($, on) => {
  const clock = engine(on)
  on('turn.complete', (_, e) => ({ turnId: e.turnId }) as never)
  await $.session.start(START)
  await $.session.state({ status: 'busy' })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await $.session.state({ status: 'idle' })
  await clock.advance(100)
  await $.session.state({ status: 'busy' })
  await clock.advance(5_000)
  expect(await ui.find({ type: 'Text', text: /● Working/ })).toBeDefined()
  await $.session.state({ status: 'idle' })
  await clock.advance(1_000)
  expect(await ui.find({ type: 'Text', text: /● Working/ })).toBeUndefined()
  await ui.unmount()
})

const BAND = {
  plugin: 'agent-glance', component: 'AbovePrompt', surface: 'terminal',
  props: {
    hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 10, bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 10 }, view: {},
  },
} as const

for (const [name, pane, isDrawn] of [
  ['shown', { isPlaced: true, isShown: true }, false],
  ['behind another tab', { isPlaced: true, isShown: false }, true],
  ['without room', { isPlaced: false, isShown: false }, true],
] as const) {
  test(`the one-line view with the panel ${name}`, async ($, on) => {
    engine(on, pane)
    await $.session.start(START)
    await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
    const ui = await $.ui.mount(BAND)
    expect((await ui.find({ type: 'Text', text: /Needs you/ })) !== undefined).toBe(isDrawn)
    await ui.unmount()
  })
}

test('a refused step update adds no step', async ($, on) => {
  engine(on)
  on('tool.call', { tool: 'TaskUpdate' }, () => ({ result: { success: false, taskId: '9', updatedFields: [] } }))
  await $.session.start(START)
  await $.tool.call({ tool: 'TaskUpdate', taskId: '9', status: 'completed' })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /steps done/ })).toBeUndefined()
  await ui.unmount()
})

for (const [name, toolUses, words] of [
  ['answered', [], /Finished, ready for you/],
  ['cut at a permission prompt', [{ id: 'x', name: 'Bash', input: {} }], /Stopped before finishing/],
] as const) {
  test(`a turn ${name} is reported as such`, async ($, on) => {
    const clock = engine(on)
    on('turn.complete', () => ({ text: '' }))
    on('turn.step', async function* (_, e) {
      return { turnId: e.turnId, index: e.index, answer: '', toolUses, stopReason: 'end_turn', usage: null } as never
    })
    await $.session.start(START)
    await $.turn.start({ text: 'go', turnId: 't' })
    await $.session.state({ status: 'busy' })
    const step = $.turn.step({ turnId: 't', index: 0, model: 'claude-opus-5-6', messageCount: 1 })
    for await (const _ of step) void _
    await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' })
    await $.session.state({ status: 'idle' })
    await clock.advance(1_000)
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    expect(await ui.find({ type: 'Text', text: words })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Opus 5.6/ })).toBeDefined()
    await ui.unmount()
  })
}
