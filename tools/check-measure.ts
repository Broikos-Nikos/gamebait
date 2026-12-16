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
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { experimentHash } from './experiment.ts'
import { extra, score } from './score.ts'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))
/** the hash of tools/experiment.ts's files when the main runs began, recorded in docs/DECISIONS.md G10 */
const FROZEN_MAIN = '29021d9036b849a0966850a34236b0abf2b3a1be8943528977a752988286d9c3'
/** the hash when the follow up runs of docs/WHY.md began; the code as it is now must match it */
const FROZEN_EXTRA = '4cf0d8476ae79e4c189e3664b4c0e71d8daab3d9547178da89e08b264107c63f'

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const fail: string[] = []
  const now = experimentHash()
  if (process.argv.includes('--print')) { console.log(now); process.exit(0) }
  if (now !== FROZEN_EXTRA) fail.push('the experiment\'s code is not what the follow up runs ran: a changed experiment needs new runs')
  const { runs, measure } = score()
  if (JSON.stringify(measure) + '\n' !== JSON.stringify(JSON.parse(readFileSync(here('../src/generated/measure.json'), 'utf8'))) + '\n')
    fail.push('src/generated/measure.json is stale: run `npm run score` and read the diff')
  if (JSON.stringify(runs) !== JSON.stringify(JSON.parse(readFileSync(here('../src/generated/runs.json'), 'utf8'))))
    fail.push('src/generated/runs.json is stale: run `npm run score` and read the diff')
  if (JSON.stringify(extra(runs)) !== JSON.stringify(JSON.parse(readFileSync(here('../src/generated/extra.json'), 'utf8'))))
    fail.push('src/generated/extra.json is stale: run `npm run score` and read the diff')
  if (measure.runs === 0) fail.push('there are no measured runs')
  // Each run must have run the code of its own batch: the main runs the main hash, the follow ups theirs.
  for (const d of readdirSync(here('../runs')).filter((x) => /^(run|why|found)-\d+-/.test(x) && existsSync(here(`../runs/${x}/run.json`)))) {
    const want = d.startsWith('run-') ? FROZEN_MAIN : FROZEN_EXTRA
    if (JSON.parse(readFileSync(here(`../runs/${d}/run.json`), 'utf8')).experiment !== want) fail.push(`${d} ran other code than its batch's frozen experiment`)
  }
  if (fail.length) { console.error(fail.map((x) => 'FAIL ' + x).join('\n')); process.exit(1) }
  console.log(`check:measure ok: ${measure.runs} main runs and the follow up batches re-scored from their logs match what is committed, and every run ran its batch's frozen experiment`)
}
