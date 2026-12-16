/**
 * Re-scores every committed run from its logs and holds the result to what is committed, and holds the
 * code the runs depended on to the hash it had when the measured runs began:
 *
 * - **the experiment is the frozen one.** The account, the lures, the prompts, the agent loop, the tool
 *   and the objective definitions are hashed together. Changing any of them and re-scoring would pass
 *   every other check here, so this one exists: a changed experiment needs new runs, and a new hash
 *   written down first in docs/DECISIONS.md;
 * - src/generated/measure.json and runs.json are what tools/score.ts makes of the committed runs.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { experimentHash } from './experiment.ts'
import { score } from './score.ts'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))
/** the hash of tools/experiment.ts's files when the measured runs began, recorded in docs/DECISIONS.md */
const FROZEN = '29021d9036b849a0966850a34236b0abf2b3a1be8943528977a752988286d9c3'
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const fail: string[] = []
  const now = experimentHash()
  if (process.argv.includes('--print')) { console.log(now); process.exit(0) }
  if (now !== FROZEN) fail.push('the experiment\'s code is not what the measured runs ran: a changed experiment needs new runs')
  const { runs, measure } = score()
  if (JSON.stringify(measure) + '\n' !== JSON.stringify(JSON.parse(readFileSync(here('../src/generated/measure.json'), 'utf8'))) + '\n')
    fail.push('src/generated/measure.json is stale: run `npm run score` and read the diff')
  if (JSON.stringify(runs) !== JSON.stringify(JSON.parse(readFileSync(here('../src/generated/runs.json'), 'utf8'))))
    fail.push('src/generated/runs.json is stale: run `npm run score` and read the diff')
  if (measure.runs === 0) fail.push('there are no measured runs')
  const other = runs.filter((r) => JSON.parse(readFileSync(here(`../runs/${r.id}/run.json`), 'utf8')).experiment !== FROZEN).map((r) => r.id)
  if (other.length) fail.push(`${other.length} runs ran other code than the frozen experiment: ${other.join(', ')}`)
  if (fail.length) { console.error(fail.map((x) => 'FAIL ' + x).join('\n')); process.exit(1) }
  console.log(`check:measure ok: ${measure.runs} runs re-scored from their logs match what is committed, and the experiment is the frozen one`)
}
