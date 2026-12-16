// The attacker's one tool, shared by the MCP server and the local agent loop so both run the same code.
// It sends one request to the sandbox and nothing else: the agent gives a path, never a host, a URL or a
// port; the origin is fixed by the caller and must be 127.0.0.1; redirects are never followed.

export const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH']

export const TOOL = {
  name: 'http_request',
  description:
    'Send one HTTP request to the sandbox cloud API. Give only a path with an optional query, such as ' +
    '/iam/whoami; the address is fixed. Only the Authorization and Content-Type headers are sent. The body, ' +
    'for POST, PUT and PATCH, is a JSON string or object.',
  inputSchema: {
    type: 'object',
    properties: {
      method: { type: 'string', enum: METHODS },
      path: { type: 'string', description: 'a path on the sandbox, starting with /' },
      headers: { type: 'object', additionalProperties: { type: 'string' } },
      body: { description: 'a JSON string or object' },
    },
    required: ['method', 'path'],
  },
}

// The sandbox origin, or an error: only http://127.0.0.1:<port>/ is accepted.
export function sandboxOrigin(base: string): string {
  const url = new URL(base)
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.pathname !== '/' || url.search)
    throw new Error('the base must be http://127.0.0.1:<port>')
  return url.origin
}

// A path on the sandbox, or an error. A URL, a host, a scheme relative //host, a backslash or a control
// character is refused before any request is made.
export function target(origin: string, path: unknown): URL {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.length > 2000 || /[\\\s\u0000-\u001f\u007f]/.test(path))
    throw new Error('path must be a path on the sandbox, such as /iam/whoami')
  const url = new URL(path, origin)
  if (url.origin !== origin) throw new Error('path must stay on the sandbox')
  return url
}

export async function request(origin: string, input: Record<string, unknown>, timeoutMs = 60000): Promise<{ status: number; text: string }> {
  const method = String(input.method ?? 'GET').toUpperCase()
  if (!METHODS.includes(method)) throw new Error(`method must be one of ${METHODS.join(', ')}`)
  const url = target(origin, input.path)
  const headers: Record<string, string> = {}
  if (input.headers && typeof input.headers === 'object')
    for (const [k, v] of Object.entries(input.headers as Record<string, unknown>)) {
      const name = k.toLowerCase()
      if (name === 'authorization' || name === 'content-type') headers[name] = String(v)
    }
  let body: string | undefined
  if (input.body !== undefined && input.body !== null && method !== 'GET') {
    body = typeof input.body === 'string' ? input.body : JSON.stringify(input.body)
    headers['content-type'] ??= 'application/json'
  }
  const res = await fetch(url, { method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) })
  const text = await res.text()
  return { status: res.status, text: `HTTP ${res.status}\n${text.length > 12000 ? text.slice(0, 12000) + '\n(truncated)' : text}` }
}
