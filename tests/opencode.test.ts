import { expect, test } from 'claude-code/testing'

import { teamOf } from '../core/roles'
import { EMPTY, headline, speedOf } from '../core/snapshot'
import { checklistOf, followReply } from '../core/checklist'
import { snapshotOf } from '../opencode/adapter'
import type { Child, Message, Source } from '../opencode/adapter'
import { MESSAGES } from './samples/opencode'

const MODEL = { id: 'deepseek-v4.1-flash-free', providerID: 'opencode' }
const DONE: Child = { isRunning: false, outcome: 'succeeded', model: MODEL }
const source = (change: Partial<Source> = {}): Source => ({
  messages: MESSAGES, isRunning: false, asks: { permissions: 0, questions: 0 },
  childOf: () => DONE, nameOf: () => 'DeepSeek V4.1 Flash', ...change,
})
const tasksOf = (from: Source, name: string) =>
  teamOf(snapshotOf(from)).find(r => r.name === name)?.tasks.map(t => [t.text, t.who].filter(Boolean).join(' / '))

let clock = 0
const said = (type: string, more: Partial<Message> = {}): Message =>
  ({ id: `m${++clock}`, type, time: { created: clock }, ...more })
const used = (name: string, input: object, status = 'completed', metadata = {}) =>
  said('assistant', { model: MODEL, content: [{ type: 'tool', id: `t${clock}`, name, time: { created: clock }, state: { status, input, metadata } }] })

test('a real finished session reads as the six roles', () => {
  const s = snapshotOf(source())
  expect(headline(s)).toBe('Your turn, some steps are still open')
  expect(s.model).toBe('DeepSeek V4.1 Flash')
  expect((speedOf(s) ?? 0) > 5 && (speedOf(s) ?? 0) < 500).toBe(true)
  expect(tasksOf(source(), 'Workers')).toEqual([
    'Find the cause / main agent', 'Fix the login code / DeepSeek V4.1 Flash helper', 'Review the fix', 'Save the lesson',
  ])
  // This agent wrote that it had started a reviewer. It had not.
  expect(tasksOf(source(), 'Checker')).toEqual(['No separate check detected'])
  expect(s.activity.some(a => a.text.includes('…'))).toBe(false)
})

test('a helper at work keeps the session working, though the agent rests', () => {
  const s = snapshotOf(source({ childOf: () => ({ ...DONE, isRunning: true }) }))
  expect(s.status).toBe('working')
  expect(s.ended).toBe(null)
  expect(snapshotOf(source({ childOf: () => ({ ...DONE, outcome: 'failed' }) })).agents[0]?.status).toBe('failed')
  // A helper OpenCode has not told us about yet is not called finished.
  expect(snapshotOf(source({ childOf: () => undefined })).agents[0]?.status).toBe('running')
})

test('open permission requests and questions read as needing the person', () => {
  const ask = snapshotOf(source({ asks: { permissions: 1, questions: 0 } }))
  expect([headline(ask), ask.waitingFor]).toEqual(['Needs you', 'permission prompt'])
  expect(snapshotOf(source({ asks: { permissions: 0, questions: 1 } })).waitingFor).toBe('input needed')
})

test('a new request starts fresh, but writing during the work does not', () => {
  const first = [said('user'), used('read', { path: '/a.ts' })]
  const during = [...first, said('user'), used('edit', { path: '/b.ts' })]
  expect(tasksOf(source({ messages: during, isRunning: true }), 'Workers')).toHaveLength(2)
  const next = [...during, said('idle', { outcome: 'succeeded' }), said('user'), used('grep', { pattern: 'x' })]
  expect(tasksOf(source({ messages: next, isRunning: true }), 'Workers')).toEqual(['Searching the files / main agent'])
})

test('a reviewing helper is the Checker, and saved memory is seen', () => {
  const messages = [
    said('user'),
    used('subagent', { agent: 'general', description: 'Review the fix' }, 'completed', { sessionID: 's' }),
    used('execute', {}, 'completed', { toolCalls: [{ tool: 'edit', status: 'completed', input: { path: '/x/MEMORY.md' } }] }),
    said('idle', { outcome: 'succeeded' }),
  ]
  expect(tasksOf(source({ messages }), 'Checker')).toEqual(['Review the fix / DeepSeek V4.1 Flash helper, report is in'])
  expect(tasksOf(source({ messages }), 'Memory')).toEqual(['Lessons saved'])
  expect(tasksOf(source({ messages }), 'Workers')).toEqual(['Editing MEMORY.md / main agent'])
})

test('an interrupted session says so and leaves nothing running', () => {
  const s = snapshotOf(source({ messages: [said('user'), used('shell', { command: 'npm test' }, 'running'), said('idle', { outcome: 'interrupted' })] }))
  expect(headline(s)).toBe('Stopped before finishing')
  expect(s.activity[0]?.status).toBe('failed')
})

test('odd or missing data does not break the panel', () => {
  expect(snapshotOf(source({ messages: [] })).startedAt).toBe(null)
  const odd = [said('user'), said('assistant'), said('assistant', { content: [null, 'x', { type: 'tool', id: 'a', name: 'constructor', time: { created: 1 }, state: { status: 'streaming', input: '{"pa' } }] }), said('assistant', { content: [{ type: 'tool' }, { type: 'tool', state: {} }] }), said('later-type')]
  expect(tasksOf(source({ messages: odd, isRunning: true }), 'Workers')).toEqual(['Using constructor / main agent'])
})

test('the checklist in a reply is read in the forms agents use', () => {
  const text = ['Todo:', '- [x] **Find the cause** — it throws', '- [ ] Fix `login.js`: ignore case', '2. [X] Two', '☑ Three', '- ☐ Four', '✅ Five', '- not a step', 'a [x] b'].join('\n')
  expect(checklistOf(text)).toEqual([
    { title: 'Find the cause', isDone: true }, { title: 'Fix login.js', isDone: false }, { title: 'Two', isDone: true },
    { title: 'Three', isDone: true }, { title: 'Four', isDone: false }, { title: 'Five', isDone: true },
  ])
})

test('the first open step is the one under way, with the helper doing it', () => {
  const wrote = (text: string) => said('assistant', { content: [{ type: 'text', text }] })
  const messages = [
    said('user'), wrote('- [ ] Fix login\n- [ ] Review it'),
    used('subagent', { description: 'Fix login' }, 'completed', { sessionID: 'a', status: 'running' }),
    said('synthetic', { metadata: { childID: 'a' } }), wrote('- [x] Fix login\n- [ ] Review it\n- [ ] Save'),
    used('subagent', { description: 'Review login fix' }, 'completed', { sessionID: 'b', status: 'running' }),
  ]
  const from = source({ messages, isRunning: false, childOf: id => ({ ...DONE, isRunning: id === 'b' }) })
  expect(tasksOf(from, 'Workers')).toEqual(['Fix login / DeepSeek V4.1 Flash helper', 'Save'])
  expect(tasksOf(from, 'Checker')).toEqual(['Review it / DeepSeek V4.1 Flash helper'])
})

test('ordinary text and code never become steps or replace the plan', () => {
  const plan = followReply(EMPTY, '- [x] Fix login\n- [ ] Deploy it', 0)
  const titles = (text: string) => followReply(plan, text, 1).tasks.map(t => `${t.title}:${t.status}`)
  const same = ['Fix login:completed', 'Deploy it:pending']
  expect(titles('Summary:\n✅ Tests pass')).toEqual(same)
  expect(titles('```md\n- [ ] sample\n```')).toEqual(same)
  expect(titles('- [x] Something else')).toEqual(same)
  expect(titles('✅ Deploy it')).toEqual(['Fix login:completed', 'Deploy it:completed'])
  expect(titles('- [ ] New plan\n- [ ] Second')).toEqual(same)
  expect(titles('- [x] Fix the login\n- [ ] Ship it')).toEqual(['Fix the login:completed', 'Ship it:pending'])
  expect(checklistOf('✅ Tests pass')).toEqual([])
})

test('a few boxes change a plan without replacing it', () => {
  const after = (plan: string, text: string) => followReply(followReply(EMPTY, plan, 0), text, 1).tasks.map(t => `${t.title}:${t.status}`)
  const plan = '- [x] Find cause\n- [ ] Fix it\n- [ ] Test it'
  expect(after(plan, 'Also noted:\n- [ ] Update docs')).toEqual(['Find cause:completed', 'Fix it:pending', 'Test it:pending'])
  expect(after(plan, 'Next:\n- [x] Fix it\n- [ ] Test it')).toEqual(['Find cause:completed', 'Fix it:completed', 'Test it:pending'])
  expect(after(plan, '- [ ] Test it\n- [ ] Ship it')).toEqual(['Find cause:completed', 'Fix it:pending', 'Test it:pending', 'Ship it:pending'])
  expect(after('- [x] Find cause\n- [ ] Fix it', 'Open questions:\n- [ ] Keep the old API?\n- [ ] Ship Friday?')).toEqual(['Find cause:completed', 'Fix it:pending'])
  const over = '- [x] A one\n- [x] B two'
  expect(after(over, 'Before merging:\n- [ ] You review the diff')).toEqual(['A one:completed', 'B two:completed'])
  expect(after(over, '- [ ] C\n- [ ] D\n- [ ] E')).toEqual(['C:pending', 'D:pending', 'E:pending'])
  // A step the agent opens again is open again.
  expect(after(over, '- [x] A one\n- [ ] B two')).toEqual(['A one:completed', 'B two:pending'])
  expect(checklistOf('````md\n```\n- [ ] sample\n```\n````\n- [ ] Real')).toEqual([{ title: 'Real', isDone: false }])
})
