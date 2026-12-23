// The footer provider Codex starts: a small MCP server on standard input and
// output. It reads the open session's record and answers with three lines.
import { closeSync, fstatSync, openSync, readdirSync, readSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { StringDecoder } from 'node:string_decoder'

import { EMPTY } from '../core/snapshot'
import type { GlanceSnapshot } from '../types'
import { readLine, snapshotNow } from './adapter'
import { footerOf } from './footer'

const URI = 'ui://agent-glance/footer'
const TOOL = {
  name: 'footer',
  title: 'Agent Glance',
  description: 'Draws the Agent Glance footer. For the Codex status line, not for the model to call.',
  inputSchema: { type: 'object', properties: {} },
  _meta: { 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: URI }] } },
}
const SESSIONS = join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'sessions')

/** The record of a session: sessions/2026/12/23/rollout-<time>-<id>.jsonl. */
const findRecord = (id: string): string | undefined => {
  if (!/^[\w-]{8,64}$/.test(id)) return undefined
  const newest = (folder: string) => readdirSync(folder).sort().reverse()
  for (const year of newest(SESSIONS).filter(name => /^\d{4}$/.test(name))) {
    for (const month of newest(join(SESSIONS, year))) {
      for (const day of newest(join(SESSIONS, year, month))) {
        const folder = join(SESSIONS, year, month, day)
        const name = readdirSync(folder).find(file => file.endsWith(`-${id}.jsonl`))
        if (name) return join(folder, name)
      }
    }
  }
  return undefined
}

type Reading = { path: string; offset: number; rest: string; decoder: StringDecoder; snapshot: GlanceSnapshot }
const readings = new Map<string, Reading>()

/** Reads what was added since last time, so a long session costs no more than a short one. */
const read = (id: string): GlanceSnapshot => {
  let r = readings.get(id)
  if (!r) {
    const path = findRecord(id)
    if (!path) return EMPTY
    r = { path, offset: 0, rest: '', decoder: new StringDecoder('utf8'), snapshot: EMPTY }
    readings.set(id, r)
  }
  const file = openSync(r.path, 'r')
  try {
    if (fstatSync(file).size < r.offset) {
      readings.delete(id)
      return EMPTY
    }
    const buffer = Buffer.alloc(1 << 20)
    for (let n; (n = readSync(file, buffer, 0, buffer.length, r.offset)) > 0; ) {
      r.offset += n
      const lines = (r.rest + r.decoder.write(buffer.subarray(0, n))).split('\n')
      r.rest = lines.pop() ?? ''
      for (const line of lines) r.snapshot = readLine(r.snapshot, line)
    }
  } finally {
    closeSync(file)
  }
  return r.snapshot
}

type Params = { uri?: string; _meta?: Record<string, { thread?: { id?: string; agent?: { state?: string } } }> }

const answer = (method: string, params: Params): unknown => {
  switch (method) {
    case 'initialize':
      return {
        protocolVersion: '2025-06-18', capabilities: { tools: {}, resources: {} },
        serverInfo: { name: 'agent-glance', version: '0.4.0' },
      }
    case 'ping': return {}
    case 'tools/list': return { tools: [TOOL] }
    case 'tools/call': return { content: [{ type: 'text', text: 'Pick Agent Glance in /statusline to see it.' }] }
    case 'resources/list': return { resources: [{ name: 'footer', uri: URI, mimeType: 'application/json' }] }
    case 'resources/templates/list': return { resourceTemplates: [] }
    case 'resources/read': {
      if (params.uri !== URI) throw new Error('Unknown resource')
      const thread = params._meta?.['com.openai/codex-statusline-state']?.thread
      let tree = null
      try {
        tree = footerOf(snapshotNow(read(thread?.id ?? ''), thread?.agent?.state, Date.now()), Date.now())
      } catch {
        // No record yet, or one that cannot be read: an empty footer, not an error.
      }
      return { contents: [{ uri: URI, mimeType: 'application/json', text: JSON.stringify(tree) }] }
    }
  }
  return undefined
}

createInterface({ input: process.stdin }).on('line', line => {
  let request: { id?: unknown; method?: unknown; params?: Params }
  try {
    request = JSON.parse(line)
  } catch {
    return
  }
  if (request?.id === undefined || typeof request.method !== 'string') return
  const reply = (body: object) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: request.id, ...body })}\n`)
  try {
    const result = answer(request.method, request.params ?? {})
    reply(result === undefined ? { error: { code: -32601, message: 'Unknown method' } } : { result })
  } catch (error) {
    reply({ error: { code: -32602, message: error instanceof Error ? error.message : 'Failed' } })
  }
})
