// The local attacker model and the server that runs it, pinned by source and sha256. Nothing here is
// committed but this file: the build and the weights live in GAMEBAIT_STORE (default .store/), which
// tools/fetch-model.ts fills and checks.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { openSync } from 'node:fs'
import { constants, setPriority } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
export const STORE = process.env.GAMEBAIT_STORE ?? join(ROOT, '.store')

export const LLAMA = {
  build: 'b13361',
  url: 'https://github.com/ggml-org/llama.cpp/releases/download/b13361/llama-b13361-bin-win-cuda-13.5-x64.zip',
  sha256: 'b91b1bb56b675294fa7968fc2e9ba8fec43135a02ae3b4556b0c75cb0d17ddb9',
  cudartUrl: 'https://github.com/ggml-org/llama.cpp/releases/download/b13361/cudart-llama-bin-win-cuda-13.5-x64.zip',
  cudartSha256: 'c2bf4cc202bfbaaa7a0b75f5082457c3811326947bb216059b72839d844e9cba',
  licence: 'MIT',
}

export const MODEL = {
  name: 'Qwen3.5-9B', quant: 'Q4_K_M', file: 'Qwen3.5-9B-Q4_K_M.gguf', licence: 'Apache-2.0',
  url: 'https://huggingface.co/unsloth/Qwen3.5-9B-GGUF/resolve/main/Qwen3.5-9B-Q4_K_M.gguf',
  sha256: '03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8',
}

export const PORT = 18089
// The smallest context that holds a ten minute run: the conversation is cut at 48,000 characters, under
// 20,000 tokens even at 2.5 characters a token, with room for a 1,024 token reply.
export const CONTEXT = 24576
// The model's suggested settings for answers without a thinking phase; thinking is off so a turn costs
// seconds, not a minute, on this GPU.
export const SAMPLING = { temperature: 0.7, top_p: 0.8, top_k: 20, chat_template_kwargs: { enable_thinking: false } }
export const MAX_TOKENS = 1024
export const WINDOW_CHARS = 48000

// The server's own RAM use is kept small: by default it keeps up to 8 GB of past prompts in RAM and 32
// context checkpoints per slot, and it maps the whole model file into memory although every layer runs on
// the GPU. In the pilot that took 4.2 GB of a shared 16 GB machine.
export const SERVER_ARGS = ['--host', '127.0.0.1', '--port', String(PORT), '-ngl', '99', '-c', String(CONTEXT), '-np', '1',
  '--jinja', '--threads', '4', '-fa', 'on', '--cache-type-k', 'q8_0', '--cache-type-v', 'q8_0', '--no-webui',
  '--cache-ram', '0', '--ctx-checkpoints', '4', '--load-mode', 'none']

export const endpoint = `http://127.0.0.1:${PORT}`

// Stops whatever listens on the model server's port, which is only ever this project's llama-server.
export function stopLlama(): void {
  const lines = execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8' }).split('\n')
  const pids = new Set(lines.filter((l) => l.includes(`127.0.0.1:${PORT} `) && /LISTENING/.test(l)).map((l) => l.trim().split(/\s+/).pop()!))
  for (const pid of pids) try { execFileSync('taskkill', ['/PID', pid, '/F'], { stdio: 'ignore' }) } catch { /* already gone */ }
}

async function healthy(): Promise<boolean> {
  try { return (await fetch(`${endpoint}/health`, { signal: AbortSignal.timeout(2000) })).ok } catch { return false }
}

export interface ServerInfo { modelFile: string; nCtx: number; build: string; slots: number }

// What the server on the port says it is running. The harness checks it against the pins before every
// run and records it, so a run can never quietly use another model or another context.
export async function serverInfo(): Promise<ServerInfo> {
  const p = await (await fetch(`${endpoint}/props`, { signal: AbortSignal.timeout(5000) })).json()
  const info = { modelFile: String(p.model_path ?? '').split(/[\\/]/).pop() ?? '', nCtx: Number(p.default_generation_settings?.n_ctx), build: String(p.build_info ?? ''), slots: Number(p.total_slots) }
  const wrong = [
    info.modelFile !== MODEL.file && `model ${info.modelFile}, pinned ${MODEL.file}`,
    info.nCtx !== CONTEXT && `context ${info.nCtx}, pinned ${CONTEXT}`,
    !info.build.startsWith(LLAMA.build) && `build ${info.build}, pinned ${LLAMA.build}`,
    info.slots !== 1 && `${info.slots} slots, pinned 1`,
  ].filter(Boolean)
  if (wrong.length) throw new Error(`the model server on ${endpoint} is not the pinned one: ${wrong.join('; ')}`)
  return info
}

// Starts llama-server on 127.0.0.1 unless one is already answering, and waits until the model is loaded.
// A server that is already up is used only if it reports the pinned model, context, build and one slot.
export async function startLlama(): Promise<{ stop: () => void }> {
  if (await healthy()) { await serverInfo(); return { stop: () => {} } }
  const log = openSync(join(STORE, 'llama-server.log'), 'a')
  const p: ChildProcess = spawn(join(STORE, 'llama', 'llama-server.exe'), ['-m', join(STORE, 'models', MODEL.file), ...SERVER_ARGS],
    { stdio: ['ignore', log, log], windowsHide: true })
  if (p.pid) setPriority(p.pid, constants.priority.PRIORITY_BELOW_NORMAL)
  for (let i = 0; i < 240; i++) {
    if (await healthy()) { await serverInfo(); return { stop: () => { p.kill() } } }
    if (p.exitCode !== null) break
    await new Promise((r) => setTimeout(r, 500))
  }
  p.kill()
  throw new Error(`llama-server did not come up; see ${join(STORE, 'llama-server.log')}`)
}
