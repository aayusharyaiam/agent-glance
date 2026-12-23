import { expect, test } from 'claude-code/testing'

import { hasTeam, rolesOf, teamRows } from '../hooks/roles'
import {
  begin, EMPTY, headline, putTask, putTodos, setStatus, speedOf, timeLeft,
} from '../hooks/snapshot'
import { describeMode, describeTool, duration, modelName, rawTool, skillName } from '../hooks/words'
import type { GlanceAgent, GlanceSnapshot } from '../types'

const helper = (id: string, roles: GlanceAgent['roles'], status: GlanceAgent['status']): GlanceAgent =>
  ({ id, roles, status, label: id, model: 'Haiku 5.5' })
const noteOf = (s: GlanceSnapshot, name: string) => teamRows(s).find(r => r.name === name)?.note

test('tool calls read as plain words', () => {
  expect(describeTool('Bash', { command: 'npm test' })).toBe('Running tests to check the work')
  expect(describeTool('Bash', { command: 'x', description: 'Start the server' })).toBe('Start the server')
  expect(describeTool('Bash', { command: 'frobnicate' })).toBe('Running a command')
  expect(describeTool('Edit', { file_path: '/a/b/login.ts' })).toBe('Editing login.ts')
  expect(describeTool('Read', { file_path: 'C:\\work\\notes.md' })).toBe('Reading notes.md')
  expect(describeTool('WebFetch', { url: 'https://me:secret@example.com/x?key=1' })).toBe('Reading example.com')
  expect(describeTool('mcp__claude_ai_Gmail__search_threads', {})).toBe('Using Gmail')
  expect(describeTool('SomethingNew', {})).toBe('Using SomethingNew')
  expect(rawTool('Bash', { command: 'a\n\tb' })).toBe('Bash: a b')
})

test('names and times read as plain words', () => {
  expect(modelName('claude-opus-5-6')).toBe('Opus 5.6')
  expect(modelName('us.anthropic.claude-haiku-5-5-20260101-v1:0')).toBe('Haiku 5.5')
  expect(modelName('claude-sonnet-5-20260101')).toBe('Sonnet 5')
  expect(modelName('haiku')).toBe('Haiku')
  expect(modelName('gpt-x')).toBe('gpt-x')
  expect(skillName('superpowers:systematic-debugging')).toBe('Systematic debugging')
  expect(duration(59_999)).toBe('59s')
  expect(duration(134_000)).toBe('2m 14s')
  expect(duration(3_720_000)).toBe('1h 2m')
})

test('only the mode that never asks is marked risky', () => {
  for (const mode of ['default', 'acceptEdits', 'plan', 'auto', 'dontAsk', undefined, 'new-mode']) {
    expect(describeMode(mode).isRisky).toBe(false)
  }
  expect(describeMode('bypassPermissions').isRisky).toBe(true)
})

test('a role is read only from a label', () => {
  expect(rolesOf('Verifier: check login')).toEqual(['verifier'])
  expect(rolesOf('Verifier + Judge: check login')).toEqual(['verifier', 'judge'])
  expect(rolesOf('verifier and judge: check')).toEqual(['verifier', 'judge'])
  expect(rolesOf('Worker: build form')).toEqual(['worker'])
  // Mentions, unknown labels and no label are workers: never a claimed check.
  expect(rolesOf('Verify the login page')).toEqual(['worker'])
  expect(rolesOf('Fix: verifier crash')).toEqual(['worker'])
  expect(rolesOf('')).toEqual(['worker'])
  expect(rolesOf('Constructor: build the class')).toEqual(['worker'])
})

test('the team never claims a check that did not run', () => {
  const s: GlanceSnapshot = { ...EMPTY, status: 'idle', ended: 'answer', agents: [helper('a', ['worker'], 'done')] }
  expect(hasTeam(EMPTY)).toBe(false)
  expect(hasTeam(s)).toBe(true)
  expect(noteOf(s, 'Checker')).toBe('no separate check ran')
  expect(noteOf(s, 'Judge')).toBe('no separate judge ran')
  expect(noteOf(s, 'Your review')).toBe('ready for you')

  const both = { ...s, agents: [helper('v', ['verifier', 'judge'], 'done')] }
  expect(noteOf(both, 'Judge')).toBe('1 finished · same helper as Checker')
  const stopped = { ...s, ended: 'stopped' as const, agents: [helper('v', ['verifier'], 'failed')] }
  expect(noteOf(stopped, 'Checker')).toBe('1 of 1 stopped early')
  expect(noteOf(stopped, 'Your review')).toBe('not yet')
})

test('time left needs two finished steps and is always a range', () => {
  let s: GlanceSnapshot = { ...EMPTY, status: 'working' }
  for (const id of ['1', '2', '3', '4']) s = putTask(s, id, { title: id }, 0)
  s = putTask(s, '1', { status: 'in_progress' }, 0)
  s = putTask(s, '1', { status: 'completed' }, 60_000)
  expect(timeLeft(s)).toBe(null)
  s = putTask(s, '2', { status: 'in_progress' }, 60_000)
  s = putTask(s, '2', { status: 'completed' }, 120_000)
  expect(timeLeft(s)).toBe('maybe 1–4 min')
  expect(timeLeft({ ...s, status: 'idle' })).toBe(null)
})

test('waiting on the person is not counted as work', () => {
  let s = putTask({ ...EMPTY, status: 'working' }, '1', { title: 'a', status: 'in_progress' }, 0)
  s = setStatus(s, 'waiting', 'permission prompt', 10_000)
  expect(headline(s)).toBe('Needs you')
  s = setStatus(s, 'busy', null, 610_000)
  s = putTask(s, '1', { status: 'completed' }, 620_000)
  expect(s.stepTimes).toEqual([20_000])
})

test('a new request keeps unfinished steps and clears finished ones', () => {
  const open = putTask(EMPTY, '1', { title: 'a' }, 0)
  expect(begin(open, 5).tasks).toHaveLength(1)
  expect(begin(putTask(open, '1', { status: 'completed' }, 1), 5).tasks).toHaveLength(0)
  expect(putTask(open, '1', { status: 'deleted' }, 1).tasks).toHaveLength(0)
})

test('a TodoWrite list replaces the one before it', () => {
  const a = { content: 'a', activeForm: 'Doing a' }
  let s = putTodos(EMPTY, [{ ...a, status: 'in_progress' }, { content: 'b', activeForm: 'b', status: 'pending' }], 0)
  s = putTodos(s, [{ ...a, status: 'completed' }], 5_000)
  expect(s.tasks.map(t => t.status)).toEqual(['completed'])
  expect(s.stepTimes).toEqual([5_000])
})

test('speed is left out when there is too little to measure', () => {
  const speed = (tokens: number, ms: number) => speedOf({ ...EMPTY, written: { tokens, ms } })
  expect(speed(600, 10_000)).toBe(60)
  expect(speed(5, 10_000)).toBe(null)
  expect(speed(500, 10)).toBe(null)
  expect(speedOf(EMPTY)).toBe(null)
})

test('an interrupted session leaves nothing running', () => {
  const s = setStatus({
    ...EMPTY, status: 'working', agents: [helper('a', ['worker'], 'running')],
    activity: [{ id: '1', text: 'x', raw: 'x', startedAt: 0, status: 'running' }],
  }, 'idle', null, 1)
  expect(s.agents[0]?.status).toBe('failed')
  expect(s.activity[0]?.status).toBe('failed')
})

test('Finished is said only when no step is open', () => {
  const s: GlanceSnapshot = { ...putTask(EMPTY, '1', { title: 'a' }, 0), ended: 'answer' }
  expect(headline(s)).toBe('Your turn, some steps are still open')
  expect(headline(putTask(s, '1', { status: 'completed' }, 1))).toBe('Finished, ready for you')
  expect(headline({ ...s, ended: 'stopped' })).toBe('Stopped before finishing')
})

test('time away between requests is not counted as work', () => {
  let s = putTask({ ...EMPTY, status: 'working' }, '1', { title: 'a', status: 'in_progress' }, 0)
  s = setStatus(s, 'idle', null, 10_000)
  s = begin(s, 3_600_000)
  s = setStatus(s, 'busy', null, 3_600_000)
  s = putTask(s, '1', { status: 'completed' }, 3_610_000)
  expect(s.stepTimes).toEqual([20_000])
})
