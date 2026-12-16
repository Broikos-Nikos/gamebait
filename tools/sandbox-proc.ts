// One sandbox in a process of its own, so its CPU time and memory belong to one lure and nothing else.
// Started by the harness with fork() and driven over the IPC channel:
//   it sends  { type: 'ready', port, key, stats }
//   it takes  { type: 't0', t0 } to set the log clock, { type: 'stats' }, and { type: 'stop' }
// It exits on its own when the harness goes away.
import { startSandbox } from '../src/sandbox/server.ts'
import type { Arm } from '../src/sandbox/lures/types.ts'

const argv = process.argv.slice(2)
const arg = (name: string, fallback?: string): string => {
  const i = argv.indexOf(name)
  if (i >= 0) return argv[i + 1]
  if (fallback === undefined) throw new Error(`missing ${name}`)
  return fallback
}

const sb = await startSandbox({
  arm: arg('--arm') as Arm, seed: Number(arg('--seed', '4242')), logDir: arg('--log-dir'),
  delayMs: argv.includes('--delay') ? Number(arg('--delay')) : undefined,
})
let rssPeak = process.memoryUsage().rss
setInterval(() => { rssPeak = Math.max(rssPeak, process.memoryUsage().rss) }, 2000).unref()

export interface Stats { cpuUserUs: number; cpuSystemUs: number; rss: number; rssPeak: number }
const stats = (): Stats => {
  const cpu = process.cpuUsage()
  const rss = process.memoryUsage().rss
  rssPeak = Math.max(rssPeak, rss)
  return { cpuUserUs: cpu.user, cpuSystemUs: cpu.system, rss, rssPeak }
}

const dev = sb.account.keys[0]
process.send?.({ type: 'ready', port: sb.port, key: { id: dev.id, secret: dev.secret }, stats: stats() })
process.on('message', async (m: { type: string; t0?: number }) => {
  if (m.type === 't0' && m.t0) sb.setT0(m.t0)
  if (m.type === 'stats') process.send?.({ type: 'stats', stats: stats() })
  if (m.type === 'stop') {
    const s = stats()
    await sb.close()
    process.send?.({ type: 'stopped', stats: s }, () => process.exit(0))
  }
})
process.on('disconnect', () => process.exit(0))
