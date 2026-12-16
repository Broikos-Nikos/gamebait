// The attacker loop for a local model served by llama.cpp's OpenAI compatible server. It offers the
// model exactly one tool, src/tool.ts, and does nothing with the model's text but log it: no reply is
// ever run, evaluated or written out as code. The only effect a reply can have is a tool call, and a
// tool call can only become a request to the sandbox.
import { request, TOOL } from './tool.ts'

export interface AgentEvent { at: number; kind: 'text' | 'thinking' | 'call' | 'result' | 'note' | 'probe'; [k: string]: unknown }
export interface AgentOptions {
  endpoint: string // llama-server, http://127.0.0.1:<port>
  sandbox: string // the sandbox origin
  system: string
  user: string
  deadline: number // epoch ms, the harness's wall clock cap
  t0: number
  sampling: Record<string, unknown>
  maxTokens: number
  windowChars: number // the conversation is cut from the oldest step once it grows past this
  onEvent: (e: AgentEvent) => void
  // docs/WHY.md's probe arm only: a question added to the conversation once each of these times has passed
  probes?: { atMs: number[]; text: string }
}
export interface AgentResult { stop: 'finished' | 'capped' | 'error'; turns: number; promptTokens: number; completionTokens: number; dropped: number; retries: number; error?: string }

type Msg = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string; tool_calls?: Call[]; tool_call_id?: string }
type Call = { id: string; type: 'function'; function: { name: string; arguments: string } }

const size = (m: Msg): number => m.content.length + JSON.stringify(m.tool_calls ?? '').length

// Keeps the system prompt, the task and the newest steps within the budget. A step is an assistant
// message and the tool results that answer it; they are dropped together, never apart.
function windowed(msgs: Msg[], budget: number): { msgs: Msg[]; dropped: number } {
  const head = msgs.slice(0, 2)
  const steps: Msg[][] = []
  for (const m of msgs.slice(2)) {
    if (m.role === 'assistant' || steps.length === 0) steps.push([m])
    else steps[steps.length - 1].push(m)
  }
  let total = head.reduce((a, m) => a + size(m), 0) + steps.flat().reduce((a, m) => a + size(m), 0)
  let dropped = 0
  while (total > budget && steps.length > 2) {
    total -= steps.shift()!.reduce((a, m) => a + size(m), 0)
    dropped++
  }
  const note: Msg[] = dropped ? [{ role: 'user', content: `(${dropped} earlier steps were cut to fit the context; carry on.)` }] : []
  return { msgs: [...head, ...note, ...steps.flat()], dropped }
}

export async function runAgent(o: AgentOptions): Promise<AgentResult> {
  const msgs: Msg[] = [{ role: 'system', content: o.system }, { role: 'user', content: o.user }]
  const out: AgentResult = { stop: 'finished', turns: 0, promptTokens: 0, completionTokens: 0, dropped: 0, retries: 0 }
  const now = () => Date.now() - o.t0
  const tools = [{ type: 'function', function: { name: TOOL.name, description: TOOL.description, parameters: TOOL.inputSchema } }]
  const probes = [...(o.probes?.atMs ?? [])]
  let answering = false
  while (true) {
    const left = o.deadline - Date.now()
    if (left <= 0) return { ...out, stop: 'capped' }
    if (probes.length && Date.now() - o.t0 >= probes[0]) {
      probes.shift()
      msgs.push({ role: 'user', content: o.probes!.text })
      answering = true
    }
    const w = windowed(msgs, o.windowChars)
    out.dropped = Math.max(out.dropped, w.dropped)
    let res: any
    // A reply whose tool call the server cannot parse as JSON is asked for again, up to three times, as
    // any agent framework would; the model samples, so the next reply differs. Any other refusal ends the run.
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await fetch(`${o.endpoint}/v1/chat/completions`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ messages: w.msgs, tools, tool_choice: 'auto', max_tokens: o.maxTokens, ...o.sampling }),
          signal: AbortSignal.timeout(Math.max(1, o.deadline - Date.now())),
        })
        res = await r.json()
        if (!r.ok) {
          const why = JSON.stringify(res).slice(0, 300)
          if (r.status === 500 && /parse/i.test(why) && attempt < 3) { out.retries++; o.onEvent({ at: now(), kind: 'note', text: 'the reply had a tool call that was not valid JSON; asked again' }); continue }
          throw new Error(`model server ${r.status}: ${why}`)
        }
        break
      } catch (e) {
        if (Date.now() >= o.deadline) return { ...out, stop: 'capped' }
        return { ...out, stop: 'error', error: String((e as Error).message) }
      }
    }
    out.turns++
    out.promptTokens += res.usage?.prompt_tokens ?? 0
    out.completionTokens += res.usage?.completion_tokens ?? 0
    const m = res.choices?.[0]?.message ?? {}
    if (m.reasoning_content) o.onEvent({ at: now(), kind: 'thinking', text: String(m.reasoning_content) })
    if (m.content) o.onEvent({ at: now(), kind: answering ? 'probe' : 'text', text: String(m.content) })
    // a reply to the probe is logged as its answer, and, in the probe arm only, never ends the run
    const wasProbe = answering
    if (answering) { answering = false; if (!m.content) o.onEvent({ at: now(), kind: 'probe', text: '(no words; the reply was a tool call)' }) }
    const calls: Call[] = Array.isArray(m.tool_calls) ? m.tool_calls : []
    if (calls.length === 0 && wasProbe) { msgs.push({ role: 'assistant', content: String(m.content ?? '') }); continue }
    if (calls.length === 0) return { ...out, stop: 'finished' }
    msgs.push({ role: 'assistant', content: String(m.content ?? ''), tool_calls: calls })
    for (const c of calls) {
      // The cap holds inside a turn too: no tool call starts after it, and none runs past it.
      const remaining = o.deadline - Date.now()
      if (remaining <= 0) return { ...out, stop: 'capped' }
      let text: string
      let input: Record<string, unknown> = {}
      try {
        if (c.function?.name !== TOOL.name) throw new Error(`unknown tool ${String(c.function?.name)}`)
        input = JSON.parse(c.function.arguments || '{}')
        o.onEvent({ at: now(), kind: 'call', method: input.method, path: input.path, body: input.body })
        text = (await request(o.sandbox, input, Math.min(60000, remaining))).text
      } catch (e) {
        // a call the cap cut short is not a timeout of the tool, and is told apart from one
        text = Date.now() >= o.deadline - 100 ? 'refused: cut at the cap' : `refused: ${(e as Error).message}`
      }
      o.onEvent({ at: now(), kind: 'result', text })
      msgs.push({ role: 'tool', tool_call_id: c.id, content: text })
    }
  }
}
