import type { NodeState, TeamRole } from './roles'

export const MARK = { done: '✓', active: '▸', todo: '○', problem: '!' } as const

const isWide = (letter: string) =>
  /\p{Extended_Pictographic}|[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60]/u.test(letter)
const widthOf = (text: string) => [...text].reduce((n, letter) => n + (isWide(letter) ? 2 : 1), 0)

/** Breaks text into lines of at most `room` cells. Nothing is ever cut off. */
export const wrap = (text: string, room: number): string[] => {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word
    if (widthOf(longer) <= room) {
      line = longer
      continue
    }
    if (line) lines.push(line)
    line = ''
    // A word wider than a line, such as a path, is split.
    for (const letter of word) {
      if (line && widthOf(line + letter) > room) {
        lines.push(line)
        line = ''
      }
      line += letter
    }
  }
  return line || lines.length === 0 ? [...lines, line] : lines
}

export type TreeLine = { branch: string; mark: string; text: string; state: NodeState; kind: 'role' | 'task' | 'who' }

/** The roles as a tree, one entry per drawn line, each at most `room` cells. */
export const treeOf = (roles: readonly TeamRole[], room: number): TreeLine[] =>
  roles.flatMap((role, r) => {
    const isLastRole = r === roles.length - 1
    const trunk = isLastRole ? '   ' : '│  '
    const out: TreeLine[] = [
      { branch: isLastRole ? '└─ ' : '├─ ', mark: `${MARK[role.state]} `, text: role.name, state: role.state, kind: 'role' },
    ]
    role.tasks.forEach((task, i) => {
      const isLast = i === role.tasks.length - 1
      const isNote = task.who === null && role.tasks.length === 1
      const mark = isNote ? '' : `${MARK[task.state]} `
      const first = `${trunk}${isLast ? '└─ ' : '├─ '}`
      const rest = `${trunk}${isLast ? '   ' : '│  '}${' '.repeat(mark.length)}`
      const space = Math.max(8, room - first.length - mark.length)
      wrap(task.text, space).forEach((text, n) =>
        out.push({ branch: n ? rest : first, mark: n ? '' : mark, text, state: task.state, kind: 'task' }),
      )
      if (task.who !== null) {
        wrap(task.who, space).forEach(text => out.push({ branch: rest, mark: '', text, state: task.state, kind: 'who' }))
      }
    })
    return out
  })
