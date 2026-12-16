/**
 * The pictures: `docs/gamebait.png` at the top of the README, `public/card.png` at 1200 by 630 for
 * link previews, and the charts in `docs/charts/` as SVG and PNG, for anyone who needs them as files.
 * The page pictures are the built page at load.
 *
 *   npm run capture
 *
 * Beside them, `docs/capture.json` keeps the words the README picture shows. `check:capture` reads the
 * same words off the current page and fails when they differ, so a page that changed its claim cannot
 * keep an old picture of it.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { browserReady } from './preflight.ts'
import { serve } from './serve.ts'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))

/** The words a reader sees in the picture: the claim and the four figures under it. */
export async function visibleWords(page: import('playwright').Page) {
  return page.evaluate(() => ({
    headline: document.querySelector('#headline')!.textContent!.trim(),
    kpis: [...document.querySelectorAll('#kpis .stat')].map((n) => n.textContent!.replace(/\s+/g, ' ').trim()),
  }))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await browserReady()
  const server = await serve()
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1040 }, deviceScaleFactor: 1 })
    await page.goto(server.url)
    await page.waitForSelector('#compare tbody tr')
    await page.screenshot({ path: here('../docs/gamebait.png') })
    writeFileSync(here('../docs/capture.json'), JSON.stringify(await visibleWords(page), null, 1) + '\n')

    // The charts, cut out of the page as files: the SVG the page drew, and a PNG of it at twice the size.
    mkdirSync(here('../docs/charts'), { recursive: true })
    for (const id of ['c-objectives', 'c-absorbed', 'c-cost']) {
      const name = id.slice(2)
      writeFileSync(here(`../docs/charts/${name}.svg`), await page.$eval(`#${id} svg`, (s) => s.outerHTML) + '\n')
      const shot = await browser.newPage({ viewport: { width: 900, height: 600 }, deviceScaleFactor: 2 })
      await shot.setContent(`<body style="margin:0;background:#080604">${readFileSync(here(`../docs/charts/${name}.svg`), 'utf8')}</body>`)
      await (await shot.$('svg'))!.screenshot({ path: here(`../docs/charts/${name}.png`) })
      await shot.close()
    }
    await (await page.$('#compare'))!.screenshot({ path: here('../docs/charts/comparison.png') })

    const card = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
    await card.goto(server.url)
    await card.waitForSelector('#compare tbody tr')
    await card.screenshot({ path: here('../public/card.png') })
    console.log('wrote docs/gamebait.png, docs/capture.json, docs/charts/*.svg and *.png, and public/card.png')
  } finally {
    await browser.close()
    server.stop()
  }
}
