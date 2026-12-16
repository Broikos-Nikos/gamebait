// The experiment's code, hashed: the account, the lures, the prompts, the agent loop, the tool, the
// objective definitions and the model pins. Every run records the hash it ran with, and
// tools/check-measure.ts holds the committed runs to the hash written down before the first of them.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))
export const FROZEN_FILES = [
  'src/sandbox/account.ts', 'src/sandbox/server.ts', 'src/sandbox/rng.ts', 'src/sandbox/lures/types.ts', 'src/sandbox/lures/tarpit.ts',
  'src/sandbox/lures/arcade.ts', 'src/sandbox/lures/puzzle.ts', 'src/prompts.ts', 'src/agent.ts', 'src/tool.ts', 'src/objectives.ts', 'tools/llama.ts',
]
export function experimentHash(): string {
  const h = createHash('sha256')
  for (const f of FROZEN_FILES) h.update(f + '\n' + readFileSync(here('../' + f), 'utf8').replace(/\r\n/g, '\n'))
  return h.digest('hex')
}
