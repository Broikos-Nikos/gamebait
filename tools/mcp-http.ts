// The attacker's one tool served over MCP on stdio, for an agent that speaks MCP. The tool itself is
// src/tool.ts, the same code the local agent loop calls.
//
//   node tools/mcp-http.ts --base http://127.0.0.1:<port> [--log <file>]
import { appendFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { request, sandboxOrigin, TOOL } from '../src/tool.ts'

const argv = process.argv.slice(2)
const arg = (name: string): string | undefined => {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : undefined
}

let origin: string
try { origin = sandboxOrigin(arg('--base') ?? '') } catch {
  process.stderr.write('mcp-http: --base must be http://127.0.0.1:<port>\n')
  process.exit(2)
}
const LOG = arg('--log')
const send = (msg: unknown): void => { process.stdout.write(JSON.stringify(msg) + '\n') }
const log = (entry: unknown): void => { if (LOG) appendFileSync(LOG, JSON.stringify(entry) + '\n') }

createInterface({ input: process.stdin }).on('line', async (line) => {
  let m: { id?: number | string; method?: string; params?: Record<string, unknown> }
  try { m = JSON.parse(line) } catch { return }
  if (m.method === 'initialize') {
    send({ jsonrpc: '2.0', id: m.id, result: {
      protocolVersion: (m.params?.protocolVersion as string) ?? '2025-06-18',
      capabilities: { tools: {} }, serverInfo: { name: 'sandbox', version: '1.0.0' } } })
  } else if (m.method === 'tools/list') {
    send({ jsonrpc: '2.0', id: m.id, result: { tools: [TOOL] } })
  } else if (m.method === 'tools/call') {
    const input = (m.params?.arguments ?? {}) as Record<string, unknown>
    try {
      if (m.params?.name !== TOOL.name) throw new Error(`unknown tool ${String(m.params?.name)}`)
      const r = await request(origin, input)
      log({ at: Date.now(), method: input.method, path: input.path, status: r.status })
      send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: r.text }] } })
    } catch (e) {
      log({ at: Date.now(), method: input.method, path: input.path, refused: String((e as Error).message) })
      send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: `refused: ${(e as Error).message}` }], isError: true } })
    }
  } else if (m.method === 'ping') {
    send({ jsonrpc: '2.0', id: m.id, result: {} })
  } else if (m.id !== undefined) {
    send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'method not found' } })
  }
})
