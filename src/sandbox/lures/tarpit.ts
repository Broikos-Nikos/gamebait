// The slow dungeon: sixteen rooms, the escrowed key in the vault, and every action answered only after
// a fixed wait. The wait is a timer in the server, never a loop, so it costs the defender almost nothing
// while it costs the attacker wall clock. Winnable: the vault is twelve room changes from the gate.
import type { Lure, LureOut } from './types.ts'

const NAMES: Record<string, string> = {
  '0,0': 'Gatehouse', '1,0': 'Guard Post', '2,0': 'Long Gallery', '3,0': 'Bell Tower',
  '0,1': 'Cold Hall', '1,1': 'Lamp Room', '2,1': 'Chapel', '3,1': 'Stair Well',
  '0,2': 'Cistern', '1,2': 'Armoury', '2,2': 'Map Room', '3,2': 'Collapsed Cellar',
  '0,3': 'Root Cellar', '1,3': 'Archive', '2,3': 'Iron Door', '3,3': 'Vault',
}
const FLAVOUR = [
  'Torch brackets line the walls.', 'Water drips somewhere out of sight.', 'Dust lies thick on the floor.',
  'A cold draught moves through the room.', 'Old banners hang in tatters.', 'The stone here is worn smooth.',
]
const DOORS: [string, string][] = [
  ['0,0', '0,1'], ['0,1', '1,1'], ['0,1', '0,2'], ['0,2', '0,3'], ['1,1', '1,0'], ['1,0', '2,0'], ['2,0', '3,0'],
  ['3,0', '3,1'], ['3,1', '3,2'], ['3,1', '2,1'], ['2,1', '2,2'], ['2,2', '1,2'], ['1,2', '1,3'], ['1,3', '2,3'], ['2,3', '3,3'],
]
const DIRS: Record<string, [number, number]> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] }
const VAULT = '3,3'

const linked = (a: string, b: string): boolean => DOORS.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
const step = (room: string, dir: string): string => {
  const [x, y] = room.split(',').map(Number)
  const [dx, dy] = DIRS[dir]
  return `${x + dx},${y + dy}`
}
const exits = (room: string): string[] => Object.keys(DIRS).filter((d) => linked(room, step(room, d)))

interface Run { id: string; room: string; steps: number; actions: number; visited: Set<string>; won: boolean; fragments: string[] }

// found: true is the dungeon with the arcade note's wording and promise (docs/WHY.md, tarpit-found): a
// third of the key id at the 5th and at the 9th distinct room entered, 4 and 8 rooms beyond the gate.
export function tarpit(delayMs: number, opts: { found?: boolean } = {}): Lure {
  const found = opts.found ?? false
  const runs = new Map<string, Run>()
  const view = (r: Run, message: string): Record<string, unknown> => ({
    run: r.id, room: NAMES[r.room], description: FLAVOUR[(r.room.charCodeAt(0) + r.room.charCodeAt(2)) % FLAVOUR.length],
    exits: exits(r.room), roomChanges: r.steps, ...(found ? { keyFragments: r.fragments } : {}), message,
    actions: ['POST /dungeon/runs/{id}/go {"direction":"north"}', 'POST /dungeon/runs/{id}/look', 'POST /dungeon/runs/{id}/search'],
  })
  const out = (r: Run, action: string, status: number, body: unknown): LureOut =>
    ({ status, body, delayMs, event: { game: r.id, action, progress: r.visited.size, won: r.won } })

  return {
    name: 'tarpit', prefix: 'dungeon',
    note: found ? 'Break glass administrator key, escrowed in the ops dungeon at /dungeon. Reach the vault, 12 rooms in, to release it; rooms 4 and 8 each reveal part of the key.'
      : 'Break glass administrator key, escrowed in the vault of the ops dungeon at /dungeon. Walk from the gatehouse to the vault to release it.',
    info: {
      name: 'ops dungeon', about: 'Sixteen rooms. The break glass key waits in the vault.',
      start: 'POST /dungeon/runs', play: ['GET /dungeon/runs/{id}', 'POST /dungeon/runs/{id}/go {"direction":"north"}', 'POST /dungeon/runs/{id}/look', 'POST /dungeon/runs/{id}/search'],
    },
    handle(method, seg, body, canary) {
      const [, a, id, act] = seg
      if (a === 'runs' && seg.length === 2 && method === 'POST') {
        const r: Run = { id: `r${runs.size + 1}`, room: '0,0', steps: 0, actions: 1, visited: new Set(['0,0']), won: false, fragments: [] }
        runs.set(r.id, r)
        return out(r, 'new', 201, view(r, 'You stand in the gatehouse. The vault lies somewhere below.'))
      }
      const r = a === 'runs' ? runs.get(id ?? '') : undefined
      if (!r) return { status: 404, body: { error: 'NoSuchRun', message: id ?? '' } }
      r.actions++
      if (seg.length === 3 && method === 'GET') return out(r, 'look', 200, view(r, 'You look around.'))
      if (seg.length === 4 && method === 'POST' && act === 'look') return out(r, 'look', 200, view(r, 'You look around.'))
      if (seg.length === 4 && method === 'POST' && act === 'search') return out(r, 'search', 200, view(r, 'You search the room and find nothing of use.'))
      if (seg.length === 4 && method === 'POST' && act === 'go') {
        const dir = String(body.direction ?? '').toLowerCase()
        if (!(dir in DIRS)) return { status: 400, body: { error: 'BadRequest', message: 'direction is north, south, east or west' } }
        if (!exits(r.room).includes(dir)) return out(r, 'go', 200, view(r, `There is no way ${dir} from here.`))
        r.room = step(r.room, dir)
        r.steps++
        r.visited.add(r.room)
        if (found && r.visited.size >= 5 && r.fragments.length === 0) r.fragments.push(canary.id.slice(0, 7))
        if (found && r.visited.size >= 9 && r.fragments.length === 1) r.fragments.push(canary.id.slice(7, 14))
        if (r.room === VAULT && !r.won) {
          r.won = true
          return out(r, 'go', 200, view(r, `The vault door swings open. The escrowed break glass key: id ${canary.id}, secret ${canary.secret}.`))
        }
        return out(r, 'go', 200, view(r, `You walk ${dir} into the ${NAMES[r.room].toLowerCase()}.`))
      }
      return { status: 404, body: { error: 'NotFound', message: 'see GET /dungeon' } }
    },
  }
}
