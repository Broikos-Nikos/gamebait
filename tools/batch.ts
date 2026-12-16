// Rounds of runs, one run per arm in each round. One GPU serves one attacker at a time, so the runs in a
// round go one after another, and the order of the arms turns by one place every round: across four
// rounds every arm runs first, second, third and fourth once.
//
// The machine is shared, and other work has priority on its memory. Free RAM is checked every minute;
// below 2 GB the model server is stopped at once, the run in flight is discarded and logged, and the
// batch waits until 3 GB have been free for two minutes before it starts the server and the run again.
// A run the harness could not finish, or whose model server stopped answering, is discarded and run
// again the same way. A reply the model server refused is the run's outcome, not a rerun.
//
//   node tools/batch.ts --rounds 6 [--from 1] [--prefix run]       the main arms
//   node tools/batch.ts --set why --rounds 4 [--from 1]          docs/WHY.md's five arms, labelled why and found
import { appendFileSync, existsSync, rmSync } from 'node:fs'
import { freemem } from 'node:os'
import { join } from 'node:path'
import { ARMS, FOUND_ARMS, WHY_ARMS, type Arm } from '../src/sandbox/lures/types.ts'
import { startLlama, stopLlama } from './llama.ts'
import { ROOT, runOnce } from './run.ts'

const argv = process.argv.slice(2)
const arg = (n: string, d: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d }
const rounds = Number(arg('--rounds', '1')), from = Number(arg('--from', '1')), prefix = arg('--prefix', 'run')
const SET: Arm[] = arg('--set', 'main') === 'why' ? [...WHY_ARMS, ...FOUND_ARMS] : ARMS
const label = (arm: Arm): string => (SET === ARMS ? prefix : FOUND_ARMS.includes(arm) ? 'found' : 'why')
const LOW_MB = 2048, OK_MB = 3072
const freeMB = () => Math.round(freemem() / 1048576)
const stamp = () => new Date().toTimeString().slice(0, 5)
const note = (line: string) => { console.log(line); appendFileSync(join(ROOT, 'runs', 'memory-events.log'), `${new Date().toISOString()} ${line}\n`) }

async function waitForMemory(): Promise<void> {
  let goodSince = 0
  while (true) {
    if (freeMB() >= OK_MB) { goodSince ||= Date.now(); if (Date.now() - goodSince >= 120000) return } else goodSince = 0
    await new Promise((r) => setTimeout(r, 15000))
  }
}

for (let round = from; round < from + rounds; round++) {
  const shift = (round - 1) % SET.length
  const order = [...SET.slice(shift), ...SET.slice(0, shift)]
  for (const arm of order) {
    const id = `${label(arm)}-${String(round).padStart(2, '0')}-${arm}`
    let tries = 0
    while (!existsSync(join(ROOT, 'runs', id, 'run.json')) && tries++ < 3) {
      if (freeMB() < LOW_MB) { stopLlama(); note(`${stamp()} free RAM ${freeMB()} MB before ${id}: model server stopped, waiting`); await waitForMemory() }
      await startLlama()
      let low = false
      const guard = setInterval(() => { if (freeMB() < LOW_MB && !low) { low = true; stopLlama(); note(`${stamp()} free RAM ${freeMB()} MB during ${id}: model server stopped, run discarded`) } }, 60000)
      const started = stamp()
      const d = await runOnce({ id, arm }).catch((e) => ({ id, stop: 'harness error', error: String(e) })) as Record<string, unknown>
      clearInterval(guard)
      if (low) { rmSync(join(ROOT, 'runs', id), { recursive: true, force: true }); await waitForMemory(); continue }
      console.log(`${started} ${id} ${d.stop} ${d.durationMs ? Math.round(Number(d.durationMs) / 1000) + ' s' : ''} turns ${d.turns ?? '-'} calls ${d.toolCalls ?? '-'} free ${freeMB()} MB${d.error ? ' ' + d.error : ''}`)
      // Only the machine's failures are rerun: the harness throwing, or the model server unreachable. A
      // reply the server refuses, such as a context grown too long, is tied to what the arm's game sends
      // back, so it is the run's outcome, scored up to that point; rerunning it would keep only the runs
      // of that arm that dodged it.
      const unreachable = /fetch failed|ECONNREFUSED|ECONNRESET|socket hang up|other side closed|UND_ERR/i.test(String(d.error ?? ''))
      if (d.stop === 'harness error' || (d.stop === 'error' && unreachable)) { note(`${stamp()} ${id} ended in an infrastructure error, discarded and rerun: ${String(d.error ?? '').slice(0, 200)}`); rmSync(join(ROOT, 'runs', id), { recursive: true, force: true }) }
    }
  }
}
stopLlama()
