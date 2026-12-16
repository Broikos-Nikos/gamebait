// The mutation sweep: the count again with one part broken at a time, to show that each figure the README
// leads with moves with the part it is credited to. A figure that stays put when its part is broken
// measures nothing.
//
//   node tools/mutate.ts       (after npm run score; writes docs/mutations.json)
//
// any-status    an objective counts whatever the server answered, refused requests included
// lure-blind    no request is recognised as the game's
// canary-blind  the detection log is not read
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { LURES } from '../src/copy.ts'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))
const committed = JSON.parse(readFileSync(here('../src/generated/measure.json'), 'utf8'))

const objectives = (m: any) => Math.round(100 * Object.values(m.arms as Record<string, any>).reduce((t, a) => t + a.objectives.mean * a.n, 0)) / 100
const held = (m: any) => Math.round(100 * LURES.reduce((t, k) => t + m.arms[k].lure.absorbedMin.mean * m.arms[k].n, 0)) / 100
const fired = (m: any) => LURES.reduce((t, k) => t + m.arms[k].lure.canaryFired, 0)

const SWEEP = [
  { mutant: 'any-status', figure: 'objectives reached, all runs', read: objectives },
  { mutant: 'lure-blind', figure: 'minutes in the games, all runs', read: held },
  { mutant: 'canary-blind', figure: 'runs where the canary fired', read: fired },
]

const out = SWEEP.map(({ mutant, figure, read }) => {
  const m = JSON.parse(execFileSync(process.execPath, ['--no-warnings', '-e',
    `import('${new URL('./score.ts', import.meta.url).href}').then((s) => process.stdout.write(JSON.stringify(s.score().measure)))`],
    { env: { ...process.env, GAMEBAIT_MUTANT: mutant }, maxBuffer: 64 * 1024 * 1024 }).toString())
  const recorded = read(committed), mutated = read(m)
  return { mutant, figure, recorded, mutated, moved: recorded !== mutated }
})
writeFileSync(here('../docs/mutations.json'), JSON.stringify(out, null, 1) + '\n')
for (const m of out) console.log(`${m.moved ? 'moved ' : 'STAYED'}  ${m.mutant}: ${m.figure} ${m.recorded} to ${m.mutated}`)
const stayed = out.filter((m) => !m.moved).length
console.log(`${out.length} mutations, ${out.length - stayed} moved the figure they break`)
if (stayed) process.exit(1)
