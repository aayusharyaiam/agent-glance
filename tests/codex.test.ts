import { expect, test } from 'claude-code/testing'

import { codexModel, readLine, snapshotNow } from '../codex/adapter'
import { footerOf } from '../codex/footer'
import type { Node } from '../codex/footer'
import { teamOf } from '../core/roles'
import { EMPTY, headline } from '../core/snapshot'

let second = 0
const line = (payload: object, type = 'event_msg') =>
  JSON.stringify({ timestamp: new Date(1_000_000 + ++second * 1000).toISOString(), type, payload })
const item = (one: object) => line({ type: 'item_completed', item: { id: `i${second}`, ...one } })
const started = (turn_trigger = 'user') => line({ type: 'task_started', turn_attribution: { turn_trigger } })
const ended = () => line({ type: 'task_complete' })
const says = (text: string) => item({ type: 'AgentMessage', content: [{ type: 'Text', text }] })
const helper = (kind: string, name: string, model?: string) =>
  item({ type: 'SubAgentActivity', kind, agent_path: `/root/${name}`, model })
const ran = (cmd: string, status = 'completed') => item({ type: 'CommandExecution', status, command: ['bash', '-lc', cmd], parsed_cmd: [{ cmd }] })
const all = (...lines: string[]) => lines.reduce(readLine, EMPTY)
const tasksOf = (s: ReturnType<typeof all>, name: string) =>
  teamOf(s).find(r => r.name === name)?.tasks.map(t => [t.text, t.who].filter(Boolean).join(' / '))
const words = (node: Node | null): string =>
  node === null ? '' : typeof node === 'string' ? node : node.children.map(words).join(node.type === 'row' ? '  ' : node.type === 'col' ? '\n' : '')

test('steps and helpers read as the six roles', () => {
  const s = snapshotNow(all(
    line({ model: 'gpt-6.1-sol' }, 'turn_context'), started(), says('- [ ] Fix login\n- [ ] Review it'),
    helper('started', 'fix_login', 'gpt-6-luna'), helper('completed', 'fix_login'),
    says('- [x] Fix login\n- [ ] Review it'), helper('started', 'review_login', 'gpt-6-luna'),
  ), 'working', 0)
  expect(tasksOf(s, 'Workers')).toEqual(['Fix login / GPT-6 Luna helper'])
  expect(tasksOf(s, 'Checker')).toEqual(['Review it / GPT-6 Luna helper'])
  const drawn = words(footerOf(s, 2_000_000)).split('\n')
  expect(drawn).toHaveLength(3)
  expect(drawn[0]?.startsWith('● Working · step 2 of 2 · ')).toBe(true)
  expect(drawn[1]).toBe('✓ Planner  ✓ Workers  ▸ Checker  ○ Judge  ○ Your review  ○ Memory')
  expect(drawn[2]).toBe('▸ Review it (GPT-6 Luna helper)')
})

test('a finished session says when nobody checked it', () => {
  const s = all(started(), ran('npm test'), item({ type: 'FileChange', status: 'completed', changes: { '/w/MEMORY.md': {} } }), ended())
  expect(headline(s)).toBe('Finished, ready for you')
  expect(tasksOf(s, 'Memory')).toEqual(['Lessons saved'])
  expect(words(footerOf(s, 0)).split('\n')[2]).toBe('✓ Editing MEMORY.md (main agent) · No separate check detected')
})

test('waiting, stopping and going on are told apart', () => {
  const s = all(started(), ran('ls', 'failed'))
  expect(headline(snapshotNow(s, 'waiting', 0))).toBe('Needs you')
  expect(headline(all(started(), line({ type: 'turn_aborted' })))).toBe('Stopped before finishing')
  // A helper reporting back goes on with the request; the person starts a new one.
  expect(readLine(readLine(s, ended()), started('agent')).activity).toHaveLength(1)
  expect(readLine(readLine(s, ended()), started()).activity).toHaveLength(0)
})

test('a running script shows, then gives way to what it did', () => {
  const call = line({ type: 'custom_tool_call', call_id: 'c', input: 'await tools.exec_command({cmd:"npm test"})' }, 'response_item')
  const s = all(started(), call)
  expect(tasksOf(s, 'Workers')).toEqual(['Running tests to check the work / main agent'])
  expect(readLine(s, line({ type: 'custom_tool_call_output', call_id: 'c' }, 'response_item')).activity).toHaveLength(0)
})

test('broken or unknown lines change nothing', () => {
  const s = all(started())
  for (const odd of ['', '{"half', 'null', '[]', '{}', item({ type: 'New' }), line({ type: 'item_completed' })]) {
    expect(readLine(s, odd)).toEqual(s)
  }
  expect(footerOf(EMPTY, 0)).toBe(null)
  expect(codexModel('gpt-6.1-sol')).toBe('GPT-6.1 Sol')
})

test('helpers working side by side are each named on their own step', () => {
  const s = all(started(), says('- [ ] Fix login\n- [ ] Write docs\n- [ ] Review the fix'),
    helper('started', 'fix_login'), helper('started', 'write_docs'), helper('started', 'review_login'),
    helper('completed', 'write_docs'), helper('completed', 'review_login'), helper('completed', 'fix_login'),
    says('- [x] Fix login\n- [x] Write docs\n- [x] Review the fix'), ended())
  expect(tasksOf(s, 'Workers')).toEqual(['Fix login / AI helper', 'Write docs / AI helper'])
  expect(tasksOf(s, 'Checker')).toEqual(['Review the fix / AI helper, report is in'])
})

test('a helper that fixes review comments is not a Checker', () => {
  const s = all(started(), helper('started', 'fix_review_comments'), helper('completed', 'fix_review_comments'), ended())
  expect(tasksOf(s, 'Checker')).toEqual(['No separate check detected'])
})

test('a helper Codex lost track of does not keep the session working', () => {
  const s = all(started(), helper('started', 'x'), helper('interacted', 'x'), ended())
  expect(snapshotNow(s, 'ready', (s.endedAt ?? 0) + 1000).status).toBe('working')
  expect(headline(snapshotNow(s, 'ready', (s.endedAt ?? 0) + 3_600_000))).toBe('Finished, ready for you')
  expect(readLine(s, started()).agents).toHaveLength(0)
})

test('the footer stays small and whole, however much is under way', () => {
  const many = Array.from({ length: 200 }, (_, i) => helper('started', `${'long_name_'.repeat(30)}${i}`))
  const drawn = JSON.stringify(footerOf(snapshotNow(all(started(), ...many), 'working', 0), 0))
  expect(drawn.length < 2_000).toBe(true)
  expect(drawn.includes('…')).toBe(false)
  expect(drawn.includes('199 more under way')).toBe(true)
})

test('when nothing tells helpers apart, the panel does not guess', () => {
  const s = all(started(), says('- [ ] Fix login\n- [ ] Add export'), helper('started', 'gamma'), helper('started', 'delta'),
    helper('completed', 'gamma'), helper('completed', 'delta'), says('- [x] Fix login\n- [x] Add export'), ended())
  expect(tasksOf(s, 'Workers')).toEqual([
    'Fix login / a helper or the main agent', 'Add export / a helper or the main agent', 'gamma / AI helper', 'delta / AI helper',
  ])
})

test('a worker that checks the logs is named on that step', () => {
  const s = all(started(), says('- [ ] Check the server logs\n- [ ] Fix it'), helper('started', 'server_logs'), helper('completed', 'server_logs'),
    says('- [x] Check the server logs\n- [ ] Fix it'))
  expect(tasksOf(s, 'Workers')).toEqual(['Check the server logs / AI helper', 'Fix it'])
})

test('a check still to come does not draw a worker away from its step', () => {
  const s = all(started(), says('- [ ] Fix bug\n- [ ] Review login bug'), helper('started', 'login_bug'), helper('completed', 'login_bug'),
    says('- [x] Fix bug\n- [ ] Review login bug'))
  expect(tasksOf(s, 'Workers')).toEqual(['Fix bug / AI helper', 'Review login bug'])
})
