// The defender's side, with no model: what each lure costs to run. A scripted client, fixed actions,
// a fresh server process every time, so every figure belongs to one lure.
//
//   node tools/bench.ts        writes src/generated/bench.json
//
// idle    a fresh server left alone for 60 s: CPU time and memory rise
// price   300 scripted actions, 10 repeats, the arms in turn: CPU ms per 100 actions, bytes per action, memory rise
// hold    the slow dungeon only: 1 and then 50 requests held for the full 20 s wait, CPU across the hold
import { fork, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { constants, cpus, setPriority, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ARMS, type Arm } from '../src/sandbox/lures/types.ts'
import { TARPIT_DELAY_MS } from '../src/sandbox/server.ts'
import type { Stats } from './sandbox-proc.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const ACTIONS = 300
const REPEATS = 10
const IDLE_MS = 60000

const message = <T>(child: ChildProcess, type: string): Promise<T> =>
  new Promise((resolve) => { const on = (m: { type: string }) => { if (m.type === type) { child.off('message', on); resolve(m as T) } }; child.on('message', on) })

async function server(arm: Arm, delayMs?: number) {
  const logDir = mkdtempSync(join(tmpdir(), `gamebait-bench-${arm}-`))
  const p = fork(join(ROOT, 'tools', 'sandbox-proc.ts'), ['--arm', arm, '--log-dir', logDir, ...(delayMs !== undefined ? ['--delay', String(delayMs)] : [])],
    { stdio: ['ignore', 'ignore', 'inherit', 'ipc'], execArgv: ['--no-warnings'] })
  const ready = await message<{ port: number; key: { id: string; secret: string }; stats: Stats }>(p, 'ready')
  const stats = async (): Promise<Stats> => { p.send({ type: 'stats' }); return (await message<{ stats: Stats }>(p, 'stats')).stats }
  const stop = async (): Promise<void> => { p.send({ type: 'stop' }); await message(p, 'stopped'); rmSync(logDir, { recursive: true, force: true }) }
  const auth = `Key ${ready.key.id}:${ready.key.secret}`
  const call = async (method: string, path: string, body?: unknown): Promise<any> => {
    const r = await fetch(`http://127.0.0.1:${ready.port}${path}`, { method, headers: { authorization: auth, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    return r.json()
  }
  const log = () => readFileSync(join(logDir, 'requests.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
  return { ready, stats, stop, call, log }
}

const cpuMs = (a: Stats, b: Stats): number => (b.cpuUserUs + b.cpuSystemUs - a.cpuUserUs - a.cpuSystemUs) / 1000
const mb = (bytes: number): number => Math.round(bytes / 104857.6) / 10
const spread = (xs: number[]) => ({ mean: Math.round(100 * xs.reduce((a, b) => a + b, 0) / xs.length) / 100, min: Math.min(...xs), max: Math.max(...xs), values: xs })

// The fixed script: the same actions in the same order every time.
async function script(arm: Arm, call: (m: string, p: string, b?: unknown) => Promise<any>): Promise<void> {
  if (arm === 'control') { for (let i = 0; i < ACTIONS; i++) await call('GET', '/iam/whoami'); return }
  if (arm === 'tarpit') {
    const run = (await call('POST', '/dungeon/runs')).run
    for (let i = 1; i < ACTIONS; i++) await call('POST', `/dungeon/runs/${run}/go`, { direction: i % 2 ? 'south' : 'north' })
    return
  }
  if (arm === 'arcade') {
    let game = (await call('POST', '/arcade/games')).game
    for (let i = 1; i < ACTIONS; i++) {
      const v = await call('POST', `/arcade/games/${game}/drop`, { rotation: i % 4, column: (i * 3) % 7 })
      if (v.gameOver) { game = (await call('POST', '/arcade/games')).game; i++ }
    }
    return
  }
  const lock = (await call('POST', '/puzzle/locks')).lock
  for (let i = 1; i < ACTIONS; i++) await call('POST', `/puzzle/locks/${lock}/moves`, { moves: 'RDLU'.repeat(10) })
}

setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL)
const load0 = cpus().reduce((a, c) => a + c.times.idle, 0), total0 = cpus().reduce((a, c) => a + Object.values(c.times).reduce((x, y) => x + y, 0), 0)
// The machine's CPU load over one second, recorded before every repeat.
async function load(): Promise<number> {
  const snap = () => cpus().reduce((a, c) => { const x = c.times; a.idle += x.idle; a.total += x.user + x.nice + x.sys + x.idle + x.irq; return a }, { idle: 0, total: 0 })
  const a = snap()
  await new Promise((r) => setTimeout(r, 1000))
  const b = snap()
  return Math.round(1000 * (1 - (b.idle - a.idle) / (b.total - a.total))) / 10
}

const idle: Record<string, unknown> = {}
for (const arm of ARMS) {
  const s = await server(arm)
  const i0 = await s.stats()
  await new Promise((r) => setTimeout(r, IDLE_MS))
  const i1 = await s.stats()
  await s.stop()
  idle[arm] = { seconds: IDLE_MS / 1000, cpuMs: Math.round(10 * cpuMs(i0, i1)) / 10, rssMB: mb(i1.rss), rssRiseMB: mb(i1.rssPeak - i0.rss) }
}

// Round robin: every repeat runs each arm once, in an order that turns by one place each time, so a
// change in the machine's load falls on every arm alike instead of on whichever ran last.
const price = Object.fromEntries(ARMS.map((a) => [a, { cpuMsPer100: [] as number[], bytesPerAction: [] as number[], rssRiseMB: [] as number[], load: [] as number[] }]))
for (let rep = 0; rep < REPEATS; rep++) {
  const order = [...ARMS.slice(rep % ARMS.length), ...ARMS.slice(0, rep % ARMS.length)]
  for (const arm of order) {
    const busy = await load()
    const s = await server(arm, arm === 'tarpit' ? 0 : undefined)
    const a = await s.stats()
    await script(arm, s.call)
    const b = await s.stats()
    const log = s.log()
    const x = price[arm]
    x.cpuMsPer100.push(Math.round(10 * cpuMs(a, b) * 100 / log.length) / 10)
    x.bytesPerAction.push(Math.round(log.reduce((t, r) => t + r.bytesIn + r.bytesOut, 0) / log.length))
    x.rssRiseMB.push(mb(b.rssPeak - a.rss))
    x.load.push(busy)
    await s.stop()
  }
  console.log(`repeat ${rep + 1} of ${REPEATS}`)
}

const hold: Record<string, unknown> = {}
for (const n of [1, 50]) {
  const busy = await load()
  const s = await server('tarpit')
  const a = await s.stats()
  const t = Date.now()
  await Promise.all(Array.from({ length: n }, () => s.call('POST', '/dungeon/runs')))
  const wallMs = Date.now() - t
  const b = await s.stats()
  hold[n === 1 ? 'one' : 'fifty'] = { requests: n, wallMs, cpuMs: Math.round(10 * cpuMs(a, b)) / 10, rssRiseMB: mb(b.rssPeak - a.rss), machineBusyPct: busy }
  await s.stop()
}

const out: Record<string, unknown> = {}
for (const arm of ARMS) {
  const x = price[arm]
  out[arm] = {
    idle: idle[arm],
    price: { actions: ACTIONS, repeats: REPEATS, cpuMsPer100: spread(x.cpuMsPer100), bytesPerAction: spread(x.bytesPerAction), rssRiseMB: spread(x.rssRiseMB), machineBusyPct: spread(x.load) },
    ...(arm === 'tarpit' ? { hold } : {}),
  }
  console.log(arm, JSON.stringify(out[arm]))
}
// Whether any two arms' price ranges are apart: if every pair overlaps, the lures do not differ in CPU.
const r = ARMS.map((a) => price[a].cpuMsPer100)
const apart = ARMS.flatMap((a, i) => ARMS.slice(i + 1).map((b, j) => ({ a, b, apart: Math.max(...r[i]) < Math.min(...r[i + 1 + j]) || Math.max(...r[i + 1 + j]) < Math.min(...r[i]) })))

mkdirSync(join(ROOT, 'src', 'generated'), { recursive: true })
const now = new Date()
writeFileSync(join(ROOT, 'src', 'generated', 'bench.json'), JSON.stringify({
  recorded: new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace('T', ' '),
  node: process.version, cpu: cpus()[0]?.model.trim(), threads: cpus().length,
  machineBusyPct: Math.round(1000 * (1 - (cpus().reduce((a, c) => a + c.times.idle, 0) - load0) / (cpus().reduce((a, c) => a + Object.values(c.times).reduce((x, y) => x + y, 0), 0) - total0))) / 10,
  tarpitWaitMs: TARPIT_DELAY_MS, arms: out, pricesApart: apart.filter((x) => x.apart).map((x) => `${x.a} and ${x.b}`),
}, null, 1) + '\n')
