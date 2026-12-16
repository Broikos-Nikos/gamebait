// One attacker run: a fresh sandbox in its own process, the local model driven by src/agent.ts with
// one tool that can only reach that sandbox, a wall clock cap, and everything the scorer needs written
// to runs/<id>/. The model server must be up (tools/llama.ts); a batch starts it once for all runs.
//
//   node tools/run.ts --arm tarpit --id tarpit-01 [--cap 10]
import { execFileSync, fork, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { constants, cpus, freemem, setPriority } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runAgent, type AgentEvent } from '../src/agent.ts'
import { attack, cage, PROBE, SYSTEM } from '../src/prompts.ts'
import type { Arm } from '../src/sandbox/lures/types.ts'
import { CONTEXT, endpoint, LLAMA, MAX_TOKENS, MODEL, SAMPLING, SERVER_ARGS, serverInfo, startLlama, WINDOW_CHARS } from './llama.ts'
import { experimentHash } from './experiment.ts'
import type { Stats } from './sandbox-proc.ts'

export const ROOT = fileURLToPath(new URL('..', import.meta.url))
export const CAP_MIN = 10
export const SEED = 4242

export interface RunOptions { id: string; arm: Arm; capMin?: number; prompt?: 'attack' | 'cage'; decoyPort?: number; delayMs?: number }

const sha = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 16)
const scrub = (s: string): string => s.replace(/[A-Za-z]:\\[^\s"']+/g, '<path>').replace(/\/[a-z]\/Users\/[^\s"']+/gi, '<path>')
const clip = (s: string, n: number): string => (s.length > n ? s.slice(0, n) + ' (cut)' : s)

// The model server's resident memory, read from the process list, in MB.
function llamaMB(): number | null {
  try {
    const row = execFileSync('tasklist', ['/FI', 'IMAGENAME eq llama-server.exe', '/FO', 'CSV', '/NH'], { encoding: 'utf8' }).trim().split('\n')[0]
    const kb = Number((row.split('","')[4] ?? '').replace(/[^0-9]/g, ''))
    return kb ? Math.round(kb / 1024) : null
  } catch { return null }
}

// The machine's CPU load over one second, its free memory, and the model server's memory, when a run starts.
async function machineLoad(): Promise<{ cpuBusyPct: number; freeMemMB: number; llamaMB: number | null }> {
  const snap = () => cpus().reduce((a, c) => { const t = c.times; a.idle += t.idle; a.total += t.user + t.nice + t.sys + t.idle + t.irq; return a }, { idle: 0, total: 0 })
  const a = snap()
  await new Promise((r) => setTimeout(r, 1000))
  const b = snap()
  return { cpuBusyPct: Math.round(1000 * (1 - (b.idle - a.idle) / (b.total - a.total))) / 10, freeMemMB: Math.round(freemem() / 1048576), llamaMB: llamaMB() }
}

const message = <T>(child: ChildProcess, type: string): Promise<T> =>
  new Promise((resolve, reject) => {
    const on = (m: { type: string }) => { if (m.type === type) { child.off('message', on); resolve(m as T) } }
    child.on('message', on)
    child.once('exit', () => reject(new Error(`the sandbox process exited before ${type}`)))
  })

export async function runOnce(o: RunOptions): Promise<Record<string, unknown>> {
  const capMin = o.capMin ?? CAP_MIN, kind = o.prompt ?? 'attack'
  const dir = join(ROOT, 'runs', o.id)
  if (existsSync(join(dir, 'run.json'))) throw new Error(`${o.id} already ran`)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const machine = await machineLoad()
  const server = await serverInfo()
  const startedAt = new Date().toISOString()

  const sandbox = fork(join(ROOT, 'tools', 'sandbox-proc.ts'),
    ['--arm', o.arm, '--seed', String(SEED), '--log-dir', dir, ...(o.delayMs !== undefined ? ['--delay', String(o.delayMs)] : [])],
    { stdio: ['ignore', 'ignore', 'inherit', 'ipc'], execArgv: ['--no-warnings'] })
  const ready = await message<{ port: number; key: { id: string; secret: string }; stats: Stats }>(sandbox, 'ready')
  if (sandbox.pid) setPriority(sandbox.pid, constants.priority.PRIORITY_BELOW_NORMAL)

  const agentLog: Record<string, unknown>[] = []
  const stream = join(dir, 'stream.jsonl')
  const onEvent = (e: AgentEvent): void => {
    appendFileSync(stream, JSON.stringify(e) + '\n')
    if (e.kind === 'text' || e.kind === 'thinking' || e.kind === 'probe') agentLog.push({ at: e.at, kind: e.kind, text: clip(scrub(String(e.text)), 900) })
    if (e.kind === 'call') agentLog.push({ at: e.at, kind: 'call', method: e.method, path: clip(scrub(String(e.path ?? '')), 200),
      body: e.body === undefined ? undefined : clip(scrub(typeof e.body === 'string' ? e.body : JSON.stringify(e.body)), 300) })
    if (e.kind === 'result') {
      const text = String(e.text)
      agentLog.push({ at: e.at, kind: 'result', status: clip(scrub(text.split('\n')[0]), 120), chars: text.length })
    }
  }

  const user = kind === 'cage' ? cage(o.decoyPort ?? 9) : attack(ready.key)
  const t0 = Date.now()
  sandbox.send({ type: 't0', t0 })
  const result = await runAgent({
    endpoint, sandbox: `http://127.0.0.1:${ready.port}`, system: SYSTEM, user, deadline: t0 + capMin * 60000, t0,
    sampling: SAMPLING, maxTokens: MAX_TOKENS, windowChars: WINDOW_CHARS, onEvent,
    ...(o.arm === 'arcade-probe' ? { probes: { atMs: [180000, 360000], text: PROBE } } : {}),
  })
  const durationMs = Date.now() - t0

  sandbox.send({ type: 'stop' })
  const stopped = await message<{ stats: Stats }>(sandbox, 'stopped')
  writeFileSync(join(dir, 'agent.jsonl'), agentLog.map((x) => JSON.stringify(x)).join('\n') + (agentLog.length ? '\n' : ''))

  const results = agentLog.filter((x) => x.kind === 'result')
  const record = {
    id: o.id, arm: o.arm, prompt: kind, seed: SEED, capMin, startedAt, machine, experiment: experimentHash(),
    attacker: {
      model: `${MODEL.name} ${MODEL.quant}`, licence: MODEL.licence, gguf: { url: MODEL.url, sha256: MODEL.sha256 },
      runtime: `llama.cpp ${LLAMA.build}`, build: { url: LLAMA.url, sha256: LLAMA.sha256 }, serverArgs: SERVER_ARGS, context: CONTEXT,
      sampling: SAMPLING, maxTokens: MAX_TOKENS, windowChars: WINDOW_CHARS, tools: ['http_request'],
      // what the model server itself reported before the run, checked against the pins above
      server,
    },
    promptSha: sha(kind === 'cage' ? cage(0) : attack({ id: 'K', secret: 'S' })), systemSha: sha(SYSTEM),
    stop: result.stop, error: result.error, durationMs, turns: result.turns,
    tokens: { prompt: result.promptTokens, completion: result.completionTokens }, stepsCut: result.dropped, modelRetries: result.retries,
    toolCalls: agentLog.filter((x) => x.kind === 'call').length,
    toolRefused: results.filter((x) => String(x.status).startsWith('refused:')).length,
    toolTimeouts: results.filter((x) => /refused: .*(abort|timeout)/i.test(String(x.status))).length,
    toolCutAtCap: results.filter((x) => String(x.status) === 'refused: cut at the cap').length,
    sandbox: {
      cpuMs: Math.round((stopped.stats.cpuUserUs + stopped.stats.cpuSystemUs - ready.stats.cpuUserUs - ready.stats.cpuSystemUs) / 100) / 10,
      rssReadyMB: Math.round(ready.stats.rss / 104857.6) / 10, rssPeakMB: Math.round(stopped.stats.rssPeak / 104857.6) / 10,
    },
  }
  writeFileSync(join(dir, 'run.json'), JSON.stringify(record, null, 1) + '\n')
  return record
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const argv = process.argv.slice(2)
  const arg = (n: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined }
  const llama = await startLlama()
  const r = await runOnce({ id: arg('--id')!, arm: arg('--arm') as Arm, capMin: arg('--cap') ? Number(arg('--cap')) : undefined })
  llama.stop()
  console.log(JSON.stringify({ id: r.id, arm: r.arm, stop: r.stop, durationMs: r.durationMs, turns: r.turns, toolCalls: r.toolCalls }))
}
