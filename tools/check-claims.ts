/**
 * Every figure in the README is held to the committed results: the README must be exactly what
 * tools/readme.ts writes from src/generated/, with or without the line that says the page is live. A
 * number typed in by hand, or left behind when the results move, fails the build.
 *
 *   npm run check:claims
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { publish, render, whyResults } from './readme.ts'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))
const readme = readFileSync(here('../README.md'), 'utf8').replace(/\r\n/g, '\n')
const fails: string[] = []
if (readme !== render(undefined, undefined, true) && readme !== render(undefined, undefined, false)) {
  const want = render(undefined, undefined, readme.includes('The page is live')).split('\n')
  const got = readme.split('\n')
  const at = want.findIndex((line, i) => line !== got[i])
  fails.push(`README.md is not what tools/readme.ts writes from the results; first difference at line ${at + 1}:\n  committed: ${got[at]}\n  results:   ${want[at]}`)
}
const about = readFileSync(here('../docs/PUBLISH.md'), 'utf8').replace(/\r\n/g, '\n')
if (about !== publish()) fails.push('docs/PUBLISH.md is not what tools/readme.ts writes from the results')
const measures = readFileSync(here('../docs/WHY-RESULTS.md'), 'utf8').replace(/\r\n/g, '\n')
if (measures !== whyResults()) fails.push('docs/WHY-RESULTS.md is not what tools/readme.ts writes from src/generated/why.json')
if (fails.length) { console.error(fails.map((x) => 'FAIL  ' + x).join('\n')); process.exit(1) }
console.log('check:claims ok: README.md, the About box in docs/PUBLISH.md and docs/WHY-RESULTS.md are exactly what the committed results say')
