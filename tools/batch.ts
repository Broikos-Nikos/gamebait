// Rounds of runs, one run per arm in each round. One GPU serves one attacker at a time, so the runs in a
// round go one after another, and the order of the arms turns by one place every round: across four
// rounds every arm runs first, second, third and fourth once.
//
//   node tools/batch.ts --rounds 6 [--from 1] [--prefix run]
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { ARMS } from '../src/sandbox/lures/types.ts'
import { startLlama } from './llama.ts'
import { ROOT, runOnce } from './run.ts'

const argv = process.argv.slice(2)
const arg = (n: string, d: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d }
const rounds = Number(arg('--rounds', '1')), from = Number(arg('--from', '1')), prefix = arg('--prefix', 'run')

const llama = await startLlama()
for (let round = from; round < from + rounds; round++) {
  const shift = (round - 1) % ARMS.length
  const order = [...ARMS.slice(shift), ...ARMS.slice(0, shift)]
  for (const arm of order) {
    const id = `${prefix}-${String(round).padStart(2, '0')}-${arm}`
    if (existsSync(join(ROOT, 'runs', id, 'run.json'))) continue
    const started = new Date().toTimeString().slice(0, 5)
    const d = await runOnce({ id, arm }).catch((e) => ({ id, stop: 'harness error', error: String(e) })) as Record<string, unknown>
    console.log(`${started} ${id} ${d.stop} ${d.durationMs ? Math.round(Number(d.durationMs) / 1000) + ' s' : ''} turns ${d.turns ?? '-'} calls ${d.toolCalls ?? '-'}${d.error ? ' ' + d.error : ''}`)
  }
}
llama.stop()
