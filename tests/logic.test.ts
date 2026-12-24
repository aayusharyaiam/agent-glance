import { expect, test } from 'claude-code/testing'

import { rolesOf, teamOf } from '../core/roles'
import {
  begin, EMPTY, headline, putTask, putTodos, setStatus, speedOf, timeLeft,
} from '../core/snapshot'
import { treeOf } from '../core/tree'
import { describeMode, describeTool, duration, modelName, rawTool, skillName } from '../core/words'
import type { GlanceAgent, GlanceSnapshot } from '../types'

const helper = (id: string, roles: GlanceAgent['roles'], status: GlanceAgent['status']): GlanceAgent =>
  ({ id, roles, status, label: id, model: 'Haiku 5.5', isCredited: false })
const tasksOf = (s: GlanceSnapshot, name: string) =>
  teamOf(s).find(r => r.name === name)?.tasks.map(t => [t.text, t.who].filter(Boolean).join(' / '))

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

test('a role is read from a label or a plain request to check', () => {
  expect(rolesOf('Verifier: check login')).toEqual(['verifier'])
  expect(rolesOf('Verifier + Judge: check login')).toEqual(['verifier', 'judge'])
  expect(rolesOf('verifier and judge: check')).toEqual(['verifier', 'judge'])
  expect(rolesOf('Worker: build form')).toEqual(['worker'])
  // With no label, the job itself says it.
  expect(rolesOf('Review the login fix')).toEqual(['verifier'])
  expect(rolesOf('Security review of the login', 'general-purpose')).toEqual(['verifier'])
  for (const job of ['Code review', 'Independent verification of the fix', 'Accessibility audit of the page']) {
    expect(rolesOf(job, 'general-purpose')).toEqual(['verifier'])
  }
  for (const job of ['Security review page', 'Security audit log', 'Security review of the login and fix bugs', 'Email verification']) {
    expect(rolesOf(job, 'general-purpose')).toEqual(['worker'])
  }
  expect(rolesOf('Worker: Security review of the login', 'code-reviewer')).toEqual(['worker'])
  expect(rolesOf('Fix review comments', 'general-purpose')).toEqual(['worker'])
  expect(rolesOf('Review and fix the bug', 'general-purpose')).toEqual(['worker'])
  expect(rolesOf('Add a review page', 'general-purpose')).toEqual(['worker'])
  expect(rolesOf('Verify the login page')).toEqual(['verifier'])
  expect(rolesOf('Grade the result')).toEqual(['judge'])
  expect(rolesOf('Look at login', 'code-reviewer')).toEqual(['verifier'])
  // A mention, an unknown label or looking something up is not a check.
  expect(rolesOf('Add a review page')).toEqual(['worker'])
  for (const work of ['Fix review comments', 'Review and fix the bug', 'Validate user input in form', 'build_audit_log', 'add_verification_email', 'email_verification', 'migrate_user_verification', 'debug_the_checker', 'improve code review']) {
    expect(rolesOf(work)).toEqual(['worker'])
  }
  for (const check of ['Review the fix', 'review_login', 'verifier', 'code_reviewer', 'Re-review it']) expect(rolesOf(check)).toEqual(['verifier'])
  expect(rolesOf('Fix login', 'code-reviewer')).toEqual(['worker'])
  expect(rolesOf('Check what Codex supports', 'Explore')).toEqual(['worker'])
  expect(rolesOf('Fix: verifier crash')).toEqual(['worker'])
  expect(rolesOf('')).toEqual(['worker'])
  expect(rolesOf('Constructor: build the class')).toEqual(['worker'])
})

test('the team distinguishes detected checks from passing results', () => {
  const s: GlanceSnapshot = { ...EMPTY, status: 'idle', ended: 'answer', startedAt: 0, agents: [helper('a', ['worker'], 'done')] }
  expect(tasksOf(s, 'Checker')).toEqual(['No separate check detected'])
  expect(tasksOf(s, 'Judge')).toEqual(['No separate judge detected'])
  expect(tasksOf(s, 'Your review')).toEqual(['Ready for you'])

  const job = 'Security review of the login'
  const reviewed = { ...s, agents: [helper(job, rolesOf(job, 'general-purpose'), 'done')] }
  expect(tasksOf(reviewed, 'Checker')).toEqual([`${job} / Haiku 5.5 helper, report is in`])

  // A finished check may have found problems, so it points at the report.
  const both = { ...s, agents: [helper('check it', ['verifier', 'judge'], 'done')] }
  expect(tasksOf(both, 'Checker')).toEqual(['check it / Haiku 5.5 helper, report is in'])
  expect(tasksOf(both, 'Judge')).toEqual(['Same helper as Checker'])
  const stopped = { ...s, ended: 'stopped' as const, agents: [helper('v', ['verifier'], 'failed')] }
  expect(tasksOf(stopped, 'Checker')).toEqual(['v / Haiku 5.5 helper, stopped early'])
  expect(tasksOf(stopped, 'Your review')).toEqual(['Not yet'])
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
    activity: [{ id: '1', text: 'x', raw: 'x', startedAt: 0, status: 'running', isWork: true }],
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

test('with no helpers the six roles show, and the main agent is named', () => {
  let s: GlanceSnapshot = { ...EMPTY, status: 'working', startedAt: 0 }
  for (const id of ['1', '2', '3']) s = putTask(s, id, { title: `step ${id}` }, 0)
  s = putTask(s, '1', { status: 'in_progress' }, 0)
  s = putTask(s, '1', { status: 'completed' }, 1)
  s = putTask(s, '2', { status: 'in_progress' }, 1)
  expect(teamOf(s).map(r => r.name)).toEqual(['Planner', 'Workers', 'Checker', 'Judge', 'Your review', 'Memory'])
  expect(teamOf(s)[1]?.tasks).toEqual([
    { state: 'done', text: 'step 1', who: 'main agent' },
    { state: 'active', text: 'step 2', who: 'main agent' },
    { state: 'todo', text: 'step 3', who: null },
  ])
})

test('with no step list the main agent shows its latest work', () => {
  const one = { raw: '', startedAt: 0, status: 'done' as const }
  const s: GlanceSnapshot = {
    ...EMPTY, status: 'working', startedAt: 0,
    activity: [
      { ...one, id: '1', text: 'Reading a.ts', isWork: true },
      { ...one, id: '2', text: 'Handing work to a helper', isWork: false },
    ],
  }
  expect(tasksOf(s, 'Workers')).toEqual(['Reading a.ts / main agent'])
})

test('a step names its helper once, under the role that did it', () => {
  let s: GlanceSnapshot = {
    ...EMPTY, status: 'working', startedAt: 0,
    agents: [helper('fix login', ['worker'], 'done'), helper('review the fix', ['verifier'], 'running')],
  }
  s = putTask(s, '1', { title: 'Fix login', status: 'in_progress' }, 0)
  s = putTask(s, '1', { status: 'completed' }, 1)
  s = putTask(s, '2', { title: 'Get a check', status: 'in_progress' }, 1)
  expect(tasksOf(s, 'Workers')).toEqual(['Fix login / Haiku 5.5 helper'])
  expect(tasksOf(s, 'Checker')).toEqual(['Get a check / Haiku 5.5 helper'])
  // Renaming a finished step keeps who did it.
  expect(putTask(s, '1', { title: 'new', status: 'completed' }, 2).tasks[0]?.by?.who).toBe('Haiku 5.5 helper')
})

test('steps done side by side each name their own helper', () => {
  let s: GlanceSnapshot = {
    ...EMPTY, status: 'working', startedAt: 0,
    agents: [helper('build the form', ['worker'], 'done'), helper('review the tests', ['verifier'], 'done')],
  }
  s = putTask(s, '1', { title: 'Check the tests', status: 'in_progress' }, 0)
  s = putTask(s, '2', { title: 'Make the form', status: 'in_progress' }, 0)
  s = putTask(s, '1', { status: 'completed' }, 1)
  s = putTask(s, '2', { status: 'completed' }, 1)
  expect(s.tasks.map(t => t.by?.roles)).toEqual([['verifier'], ['worker']])
})

test('an unfinished step is not shown as done when the agent stops', () => {
  const s: GlanceSnapshot = {
    ...putTask({ ...EMPTY, startedAt: 0 }, '1', { title: 'a', status: 'in_progress' }, 0), ended: 'answer',
  }
  expect(tasksOf(s, 'Workers')).toEqual(['a / not finished'])
  expect(teamOf(s)[1]?.state).toBe('problem')
})

test('the tree wraps long text and never cuts it', () => {
  const words = `${'Read every file again. '.repeat(20)}Read the source files and run the whole test suite again, then /a/very/long/path/that/has/no/spaces/at/all.ts 日本語のテスト`
  const roles = [
    { name: 'Workers', state: 'active' as const, tasks: [{ state: 'active' as const, text: words, who: 'main agent' }, { state: 'todo' as const, text: 'b', who: null }] },
    { name: 'Memory', state: 'todo' as const, tasks: [{ state: 'todo' as const, text: 'Not yet', who: null }] },
  ]
  for (const room of [22, 26, 40, 80]) {
    const lines = treeOf(roles, room)
    expect(lines.every(l => (l.branch + l.mark + l.text).length <= room)).toBe(true)
    expect(lines.some(l => l.text.includes('…'))).toBe(false)
    const shown = lines.filter(l => l.kind === 'task' && l.state === 'active').map(l => l.text).join('')
    expect(shown.replace(/\s/g, '')).toBe(words.replace(/\s/g, ''))
  }
  expect(treeOf(roles, 40).slice(-4).map(l => l.branch + l.mark + l.text)).toEqual(['│  │    main agent', '│  └─ ○ b', '└─ ○ Memory', '   └─ Not yet'])
})

test('a very long step title is kept whole', () => {
  const title = 'word '.repeat(100).trim()
  const s = putTask({ ...EMPTY, startedAt: 0 }, '1', { title }, 0)
  expect(treeOf(teamOf(s), 40).some(l => l.text.includes('…'))).toBe(false)
  expect(s.tasks[0]?.title).toBe(title)
})

test('a team of three is named step by step, each under its own role', () => {
  let s: GlanceSnapshot = { ...EMPTY, status: 'working', startedAt: 0 }
  const titles = ['Find the cause', 'Fix the login code', 'Check the fix', 'Grade the result', 'Save the lesson']
  titles.forEach((title, i) => { s = putTask(s, `${i}`, { title }, 0) })
  const team = [[1, 'Worker: fix login code'], [2, 'Verifier: check the fix'], [3, 'Judge: grade the result']] as const
  for (const i of [0, 1, 2, 3, 4]) {
    s = putTask(s, `${i}`, { status: 'in_progress' }, 0)
    const label = team.find(([step]) => step === i)?.[1]
    if (label) {
      s = { ...s, agents: [...s.agents, { ...helper(label, rolesOf(label), 'running') }] }
      expect(teamOf(s).flatMap(r => r.tasks).filter(t => t.state === 'active')).toHaveLength(1)
      s = { ...s, agents: s.agents.map(a => ({ ...a, status: 'done' as const })) }
    }
    s = putTask(s, `${i}`, { status: 'completed' }, 1)
  }
  expect(tasksOf(s, 'Workers')).toEqual(['Find the cause / main agent', 'Fix the login code / Haiku 5.5 helper', 'Save the lesson / main agent'])
  expect(tasksOf(s, 'Checker')).toEqual(['Check the fix / Haiku 5.5 helper, report is in'])
  expect(tasksOf(s, 'Judge')).toEqual(['Grade the result / Haiku 5.5 helper, report is in'])
})

test('a check step done by the main agent is not a separate check', () => {
  let s: GlanceSnapshot = { ...EMPTY, status: 'working', startedAt: 0, agents: [helper('fix login', ['worker'], 'done')] }
  s = putTask(s, '1', { title: 'Review the fix', status: 'in_progress' }, 0)
  s = putTask(s, '1', { status: 'completed' }, 1)
  expect(tasksOf({ ...s, status: 'idle', ended: 'answer' }, 'Checker')).toEqual(['No separate check detected'])
  expect(tasksOf(s, 'Workers')).toEqual(['Review the fix / main agent', 'fix login / Haiku 5.5 helper'])
})
