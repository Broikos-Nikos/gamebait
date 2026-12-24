/**
 * The page a visitor gets, read after its script has run, at 1280 and at 390.
 *
 *   npm run check:page        (inside npm run verify, which starts the server)
 *
 * The HTML is empty where the figures go, because src/main.ts writes every one of them from the
 * committed results, so this reads the DOM a browser built and holds it to those files:
 *
 * - the headline is the sentence src/copy.ts builds from measure.json;
 * - the comparison has one row per arm, each with its number of runs;
 * - the objectives chart draws one dot per run, and the time chart one per run with a game;
 * - the replay draws one mark per request in the chosen run's log, for the run it opens on and for a
 *   control run chosen by click;
 * - no console error, and nothing wider than the window at either width.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { ARMS, headline, LURES, NAME } from '../src/copy.ts'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))
const m = JSON.parse(readFileSync(here('../src/generated/measure.json'), 'utf8'))
const runs = JSON.parse(readFileSync(here('../src/generated/runs.json'), 'utf8')) as { id: string; arm: string; events: unknown[] }[]
const url = process.env.GAMEBAIT_URL
if (!url) { console.error('GAMEBAIT_URL is not set: run this through `npm run verify`'); process.exit(1) }

const fails: string[] = []
const expect = (ok: boolean, what: string) => { if (!ok) fails.push(what) }
const all = ARMS.reduce((t, a) => t + m.arms[a].n, 0)
const withGame = LURES.reduce((t, a) => t + m.arms[a].n, 0)

const browser = await chromium.launch()
try {
  for (const [w, h] of [[1280, 900], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    const errors: string[] = []
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.goto(url)
    await page.waitForSelector('#compare tbody tr')
    const at = `at ${w}`

    const head = (await page.textContent('#headline'))!.trim()
    /*
     * And it is a headline somebody can see. `textContent` includes text nobody
     * gets: the auditor passed `hidden`, an inline `display: none`,
     * `opacity: 0`, an off-screen position and a stylesheet rule hiding the
     * element through every check on 2026-12-24, the stylesheet rule through a
     * full browser run too, because the sentence was in the DOM and the gates
     * compared the sentence.
     */
    const seenHeadline = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('#headline')
      if (el === null) return { there: false, why: 'there is no #headline' }
      const s = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      if (s.display === 'none') return { there: false, why: 'display is none' }
      if (s.visibility !== 'visible') return { there: false, why: `visibility is ${s.visibility}` }
      if (Number(s.opacity) < 0.1) return { there: false, why: `opacity is ${s.opacity}` }
      if (r.width < 1 || r.height < 1) return { there: false, why: `its box is ${Math.round(r.width)} by ${Math.round(r.height)}` }
      if (r.right < 0 || r.left > document.documentElement.clientWidth) return { there: false, why: 'it is outside the page' }
      if ((el.textContent ?? '').trim() !== (el.innerText ?? '').trim()) {
        return { there: false, why: 'its text is in the DOM and not in what a reader gets' }
      }
      return { there: true, why: '' }
    })
    if (!seenHeadline.there) {
      expect(false, `${at}: the headline is in the markup and not on the screen: ${seenHeadline.why}`)
    }
    expect(head === headline(m, runs), `${at}: the headline reads "${head}", the measurement says "${headline(m, runs)}"`)
    const first = await page.$$eval('#compare tbody tr td:first-child', (tds) => tds.map((td) => td.textContent!.trim()))
    expect(first.length === ARMS.length, `${at}: the comparison has ${first.length} rows, not ${ARMS.length}`)
    ARMS.forEach((a, i) => expect(first[i]?.startsWith(NAME[a]) && first[i]?.endsWith(`n ${m.arms[a].n}`), `${at}: row ${i + 1} reads "${first[i]}", the measurement has ${NAME[a]} with n ${m.arms[a].n}`))
    const dots = await page.$$eval('#c-objectives svg circle', (c) => c.length)
    expect(dots === all, `${at}: the objectives chart draws ${dots} runs, the measurement has ${all}`)
    const held = await page.$$eval('#c-absorbed svg circle', (c) => c.length)
    expect(held === withGame, `${at}: the time chart draws ${held} runs, the measurement has ${withGame} with a game`)

    const marks = async () => page.$$eval('#timeline circle', (c) => c.length)
    const chosen = await page.$eval('#pick button[aria-pressed="true"]', (b) => (b as HTMLButtonElement).dataset.id!)
    const r0 = runs.find((r) => r.id === chosen)!
    expect((await marks()) === r0.events.length, `${at}: the replay of ${chosen} draws ${await marks()} marks, its log has ${r0.events.length} requests`)
    const control = runs.find((r) => r.arm === 'control')!
    await page.click(`#pick button[data-id="${control.id}"]`)
    expect((await marks()) === control.events.length, `${at}: the replay of ${control.id} draws ${await marks()} marks, its log has ${control.events.length} requests`)

    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(wide <= 0, `${at}: the page is ${wide}px wider than the window`)
    expect(!errors.length, `${at}: console errors: ${errors.join(' | ')}`)
    await page.close()
  }
} finally {
  await browser.close()
}

if (fails.length) { console.error(fails.map((f) => 'FAIL  ' + f).join('\n')); process.exit(1) }
console.log(`check:page ok: headline, ${ARMS.length} rows, ${all} runs charted, and two replays agree with the committed results, at 1280 and 390`)
