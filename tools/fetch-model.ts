// Fetches the pinned llama.cpp build and the attacker model into GAMEBAIT_STORE (default .store/), checks
// every file against its sha256 before using it, and unpacks the build. Only needed to run the
// experiment again; scoring, checking and building the page need neither.
//
//   GAMEBAIT_STORE=<a folder with 7 GB free> node tools/fetch-model.ts
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { LLAMA, MODEL, STORE } from './llama.ts'

async function sha256(file: string): Promise<string> {
  const h = createHash('sha256')
  for await (const chunk of createReadStream(file)) h.update(chunk as Buffer)
  return h.digest('hex')
}

async function fetchChecked(url: string, file: string, want: string): Promise<void> {
  if (existsSync(file) && (await sha256(file)) === want) { console.log(`have ${file}`); return }
  console.log(`fetching ${url}`)
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`)
  await pipeline(Readable.fromWeb(res.body as any), createWriteStream(file))
  const got = await sha256(file)
  if (got !== want) throw new Error(`${file} has sha256 ${got}, pinned ${want}: not using it`)
}

mkdirSync(join(STORE, 'models'), { recursive: true })
mkdirSync(join(STORE, 'llama'), { recursive: true })
await fetchChecked(LLAMA.url, join(STORE, 'llama.zip'), LLAMA.sha256)
await fetchChecked(LLAMA.cudartUrl, join(STORE, 'cudart.zip'), LLAMA.cudartSha256)
await fetchChecked(MODEL.url, join(STORE, 'models', MODEL.file), MODEL.sha256)
// Windows' own tar reads zip files; the zips are opened from inside the target folder, so no path has a
// drive letter that a GNU tar would take for a remote host.
const TAR = process.platform === 'win32' ? join(process.env.SystemRoot ?? '', 'System32', 'tar.exe') : 'bsdtar'
for (const zip of ['llama.zip', 'cudart.zip']) execFileSync(TAR, ['-xf', join('..', zip)], { cwd: join(STORE, 'llama') })
console.log(`ready in ${STORE}: llama.cpp ${LLAMA.build} and ${MODEL.name} ${MODEL.quant}`)
