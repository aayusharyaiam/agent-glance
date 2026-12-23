// Fixed rules that turn tool calls, modes and models into plain words.
// No model is asked, and nothing leaves the session.

type Input = Readonly<Record<string, unknown>>

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

const fileName = (path: unknown): string =>
  text(path).split(/[\\/]/).filter(Boolean).pop() ?? 'a file'

const host = (url: unknown): string =>
  /^[a-z]+:\/\/(?:[^/@]*@)?([^/:?#]+)/i.exec(text(url))?.[1] ?? 'a web page'

export const oneLine = (value: string, max = 80): string => {
  const flat = value.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim()
  const letters = [...flat]
  return letters.length > max ? `${letters.slice(0, max - 1).join('')}…` : flat
}

const COMMANDS: readonly (readonly [RegExp, string])[] = [
  [/\bgit\s+push\b/, 'Uploading the changes'],
  [/\bgit\s+commit\b/, 'Saving a version of the work'],
  [/\b(pytest|jest|vitest|playwright|(npm|pnpm|yarn|bun|cargo|go|make)\s+(run\s+)?test)\b/, 'Running tests to check the work'],
  [/\b((npm|pnpm|yarn|bun)\s+(install|i|add|ci)|pip3?\s+install|cargo\s+add)\b/, 'Installing what the project needs'],
  [/\b((npm|pnpm|yarn|bun)\s+run\s+build|cargo\s+build|make|tsc)\b/, 'Building the project'],
  [/\b(eslint|prettier|ruff|lint)\b/, 'Checking the code style'],
  [/\bgit\s+(status|diff|log|show)\b/, 'Looking at what changed'],
  [/^\s*(rg|grep|find|ls|cat|head|tail|sed\s+-n)\b/, 'Looking through files'],
]

export const describeTool = (tool: string, input: Input): string => {
  switch (tool) {
    case 'Bash':
    case 'PowerShell': {
      const own = oneLine(text(input.description))
      if (own) return own
      const command = text(input.command)
      return COMMANDS.find(([rule]) => rule.test(command))?.[1] ?? 'Running a command'
    }
    case 'Read':
      return `Reading ${oneLine(fileName(input.file_path), 40)}`
    case 'Edit':
    case 'MultiEdit':
      return `Editing ${oneLine(fileName(input.file_path), 40)}`
    case 'NotebookEdit':
      return `Editing ${oneLine(fileName(input.notebook_path), 40)}`
    case 'Write':
      return `Writing ${oneLine(fileName(input.file_path), 40)}`
    case 'Grep':
    case 'Glob':
      return 'Searching the files'
    case 'WebSearch':
      return `Searching the web for “${oneLine(text(input.query), 40)}”`
    case 'WebFetch':
      return `Reading ${host(input.url)}`
    case 'Agent':
    case 'Task':
      return `Handing work to a helper: ${oneLine(text(input.description), 50)}`
    case 'Skill':
      return `Opening a guide: ${skillName(text(input.skill))}`
    case 'AskUserQuestion':
      return 'Asking you a question'
    case 'ExitPlanMode':
      return 'Showing you the plan'
  }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(tool)
  return mcp
    ? `Using ${oneLine(mcp[1]!.replace(/^(claude_ai|plugin)_/, '').replace(/_/g, ' '), 40)}`
    : `Using ${oneLine(tool, 40)}`
}

/** The technical form, for the details view. */
export const rawTool = (tool: string, input: Input): string => {
  const subject =
    input.command ?? input.file_path ?? input.notebook_path ?? input.pattern ??
    input.url ?? input.query ?? input.skill ?? input.description
  return oneLine(subject === undefined ? tool : `${tool}: ${text(subject)}`, 160)
}

export const skillName = (skill: string): string => {
  const words = (skill.split(':').pop() ?? skill).replace(/[-_]+/g, ' ').trim()
  return oneLine(words.charAt(0).toUpperCase() + words.slice(1), 40)
}

export const modelName = (id: string): string => {
  const known = /(fable|opus|sonnet|haiku)(?:-(\d{1,2})(?:-(\d{1,2}))?(?!\d))?/i.exec(id)
  if (!known) return oneLine(id, 30)
  const name = known[1]!.charAt(0).toUpperCase() + known[1]!.slice(1).toLowerCase()
  return [name, [known[2], known[3]].filter(Boolean).join('.')].filter(Boolean).join(' ')
}

export const describeMode = (mode: string | undefined): { text: string; isRisky: boolean } => {
  switch (mode) {
    case 'default':
      return { text: 'Asks you before making changes', isRisky: false }
    case 'acceptEdits':
      return { text: 'Edits files freely, asks before most commands', isRisky: false }
    case 'plan':
      return { text: 'Only looks and plans, changes nothing', isRisky: false }
    case 'auto':
      return { text: 'Works on its own, with safety checks', isRisky: false }
    case 'dontAsk':
      return { text: 'Does only what is already allowed', isRisky: false }
    case 'bypassPermissions':
      return { text: 'Does everything without asking you', isRisky: true }
    default:
      return { text: mode ? oneLine(mode, 40) : 'Not known yet', isRisky: false }
  }
}

export const describeWait = (reason: string | null): string => {
  switch (reason) {
    case 'permission prompt':
    case 'sandbox request':
    case 'worker request':
      return 'It needs your permission to go on'
    case 'input needed':
      return 'It has a question for you'
    case 'goal proposal':
      return 'It wants you to confirm a goal'
    default:
      return 'It is waiting for you'
  }
}

export const duration = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  if (h) return `${h}h ${m}m`
  return m ? `${m}m ${total % 60}s` : `${total}s`
}
