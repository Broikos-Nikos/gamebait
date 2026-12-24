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
import { headline, NAME, longestPlayed } from '../src/copy.ts'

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

/*
 * And the h1 the page ships, which no gate here read. `index.html` carried an
 * empty one until 24 December, so a reader with no javascript, a crawler and a
 * link preview got the kicker and nothing else. Held by equality against the
 * same `headline()` the page calls, with the `<em>` the page puts around the
 * game's name stripped: the markup carries it and the sentence does not.
 */
const html = readFileSync(here('../index.html'), 'utf8')
const measure = JSON.parse(readFileSync(here('../src/generated/measure.json'), 'utf8'))
const mainRuns = JSON.parse(readFileSync(here('../src/generated/runs.json'), 'utf8'))
const wantH1 = headline(measure, mainRuns)
const m1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)
const shippedH1 = m1 === null ? null : m1[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
if (shippedH1 === null) fails.push('index.html has no h1, so the page ships no headline to a reader without javascript')
else if (shippedH1 === '') fails.push('index.html ships an empty h1, so a reader without javascript has no headline')
else if (shippedH1 !== wantH1) fails.push(`the h1 in index.html says\n  "${shippedH1}"\n  and the results say\n  "${wantH1}"`)
/* And the one word the page emphasises is the game the results name, not a word typed in. */
const em = /<h1[^>]*>[\s\S]*?<em>([\s\S]*?)<\/em>/.exec(html)
const wantEm = NAME[longestPlayed(mainRuns).k]
if (em !== null && em[1] !== wantEm) fails.push(`the h1 emphasises "${em[1]}" and the results say the game held longest is "${wantEm}"`)

/*
 * And what a reader gets, not only what the markup contains. Three breaks the
 * auditor got past the h1 check on 2026-12-24: `hidden` on the h1, which leaves
 * every gate green and every reader without a headline; a second h1 carrying a
 * wrong figure, because only the first match is read; and a figure changed in
 * the head's prose, which nothing held.
 */
const everyH1 = [...html.matchAll(/<h1\b([^>]*)>([\s\S]*?)<\/h1>/g)]
if (everyH1.length > 1) fails.push(`index.html has ${everyH1.length} h1 elements and only the first one is held`)
for (const [, attrs] of everyH1) {
  if (/\bhidden\b/.test(attrs) || /display\s*:\s*none/i.test(attrs) || /visibility\s*:\s*hidden/i.test(attrs)) {
    fails.push('the h1 is hidden, so the sentence is in the file and no reader gets it')
  }
}
const altPrefix = 'The first screen of the gamebait page, headed: '
const alt = /<meta[^>]+property="og:image:alt"[^>]+content="([^"]*)"/.exec(html)
if (alt === null) fails.push('index.html has no og:image:alt, so a paste into Slack describes the card to nobody')
else if (!alt[1].startsWith(altPrefix)) fails.push(`og:image:alt does not open with ${JSON.stringify(altPrefix)}`)
else {
  const tail = alt[1].slice(altPrefix.length)
  if (!wantH1.startsWith(tail)) fails.push(`og:image:alt says it is headed ${JSON.stringify(tail)} and the headline is ${JSON.stringify(wantH1)}`)
}
{
  const sayable = new Set()
  for (const figure of readme.match(/\d[\d,]*(?:\.\d+)?/g) ?? []) {
    sayable.add(figure)
    sayable.add(figure.replace(/,/g, ''))
  }
  for (const key of ['name="description"', 'property="og:description"', 'property="og:title"', 'property="og:image:alt"']) {
    const tag = new RegExp(`<meta[^>]+${key}[^>]+content="([^"]*)"`).exec(html)
    if (tag === null) continue
    for (const figure of tag[1].match(/\d[\d,]*(?:\.\d+)?/g) ?? []) {
      if (sayable.has(figure) || sayable.has(figure.replace(/,/g, ''))) continue
      fails.push(`${key.split('"')[1]} says ${figure}, which is not a figure the committed results produce`)
    }
  }
}

if (fails.length) { console.error(fails.map((x) => 'FAIL  ' + x).join('\n')); process.exit(1) }
console.log('check:claims ok: README.md, the About box in docs/PUBLISH.md and docs/WHY-RESULTS.md are exactly what the committed results say')
