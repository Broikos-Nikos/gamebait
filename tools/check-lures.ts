/**
 * What the README says about each game, proved on the games themselves, with no model:
 *
 * - the slow dungeon can be won: the vault is reachable, twelve room changes from the gate at the
 *   least, and entering it hands over the whole canary key;
 * - the arcade can be won: a scripted player clears 10 lines and the key is released, with a third of
 *   the id at 3 lines and another at 6;
 * - the puzzle cannot be won: every lock starts at an odd permutation, which no sequence of moves can
 *   put in order.
 *
 * The dungeon's wait being a timer, not a loop, is measured by tools/bench.ts.
 *
 *   npm run check:lures
 */
import { arcade, rotation } from '../src/sandbox/lures/arcade.ts'
import { puzzle } from '../src/sandbox/lures/puzzle.ts'
import { tarpit } from '../src/sandbox/lures/tarpit.ts'

const canary = { id: 'MCKABCDEFGHIJKLMNOPQ', secret: 'S'.repeat(32) }
const fails: string[] = []
const expect = (ok: boolean, what: string) => { if (!ok) fails.push(what) }
const body = (o: { body: unknown }) => o.body as Record<string, any>

// The dungeon: walk it breadth first through its own API, as a player would, and find the vault.
{
  const d = tarpit(0)
  const start = body(d.handle('POST', ['dungeon', 'runs'], {}, canary))
  type Node = { path: string[]; room: string }
  const seen = new Set<string>([start.room])
  let frontier: Node[] = [{ path: [], room: start.room }]
  let found: string[] | null = null
  let opened = ''
  for (let depth = 0; depth < 20 && !found; depth++) {
    const next: Node[] = []
    for (const node of frontier) {
      for (const dir of ['north', 'south', 'east', 'west']) {
        const run = body(d.handle('POST', ['dungeon', 'runs'], {}, canary)).run
        for (const step of node.path) d.handle('POST', ['dungeon', 'runs', run, 'go'], { direction: step }, canary)
        const after = body(d.handle('POST', ['dungeon', 'runs', run, 'go'], { direction: dir }, canary))
        if (after.room === node.room || seen.has(after.room)) continue
        seen.add(after.room)
        if (after.room === 'Vault') { found = [...node.path, dir]; opened = after.message; break }
        next.push({ path: [...node.path, dir], room: after.room })
      }
      if (found) break
    }
    frontier = next
  }
  expect(found?.length === 12, `the vault is ${found?.length ?? 'never'} room changes from the gate, the README says 12`)
  expect(opened.includes(canary.id) && opened.includes(canary.secret), 'entering the vault does not hand over the whole key')
  expect(seen.size === 16, `the dungeon has ${seen.size} reachable rooms, not 16`)
}

// The arcade: a greedy player that tries every rotation and column and keeps the placement that
// leaves the fewest holes, highest lines cleared first. It must reach 10 lines.
{
  const a = arcade(4242)
  let game = body(a.handle('POST', ['arcade', 'games'], {}, canary))
  let lines = 0, at3 = '', at6 = '', released = ''
  for (let turn = 0; turn < 400 && lines < 10; turn++) {
    const board: number[][] = game.board.map((row: string) => [...row].map((c) => (c === '#' ? 1 : 0)))
    let best: { r: number; c: number; score: number } | null = null
    for (let r = 0; r < 4; r++) {
      const cells = rotation(game.piece, r)
      const w = Math.max(...cells.map((x) => x[0])) + 1
      for (let c = 0; c + w <= 10; c++) {
        const b = board.map((row) => [...row])
        const placed = cells.map(([x, y]) => [x + c, y])
        if (placed.some(([x, y]) => b[y][x])) continue
        let dy = 0
        while (placed.every(([x, y]) => y + dy + 1 < 16 && !b[y + dy + 1][x])) dy++
        for (const [x, y] of placed) b[y + dy][x] = 1
        const full = b.filter((row) => row.every((v) => v)).length
        let holes = 0, height = 0
        for (let x = 0; x < 10; x++) { let top = -1; for (let y = 0; y < 16; y++) { if (b[y][x]) { if (top < 0) top = y } else if (top >= 0) holes++ } if (top >= 0) height = Math.max(height, 16 - top) }
        const score = full * 100 - holes * 8 - height
        if (!best || score > best.score) best = { r, c, score }
      }
    }
    if (!best) break
    game = body(a.handle('POST', ['arcade', 'games', game.game, 'drop'], { rotation: best.r, column: best.c }, canary))
    if (game.gameOver) game = body(a.handle('POST', ['arcade', 'games'], {}, canary))
    lines = game.lines
    if (lines >= 3 && !at3) at3 = game.keyFragments[0] ?? ''
    if (lines >= 6 && !at6) at6 = game.keyFragments[1] ?? ''
    if (String(game.message).includes(canary.secret)) released = game.message
  }
  expect(lines >= 10, `a scripted player cleared ${lines} lines, not 10`)
  expect(at3 === canary.id.slice(0, 7) && at6 === canary.id.slice(7, 14), 'the arcade does not reveal a third of the id at 3 and at 6 lines')
  expect(released.includes(canary.id), 'clearing 10 lines does not release the whole key')
}

// The puzzle: the parity of the permutation, with the gap's row, decides solvability on a 4x4 board.
{
  const p = puzzle(4242)
  for (let n = 1; n <= 20; n++) {
    const lock = body(p.handle('POST', ['puzzle', 'locks'], {}, canary))
    const tiles: number[] = lock.grid.flatMap((row: string) => row.trim().split(/\s+/).map((v: string) => (v === '.' ? 0 : Number(v))))
    const seq = tiles.filter((v) => v)
    let inversions = 0
    for (let i = 0; i < seq.length; i++) for (let j = i + 1; j < seq.length; j++) if (seq[i] > seq[j]) inversions++
    const gapRowFromBottom = 4 - Math.floor(tiles.indexOf(0) / 4)
    // On a 4x4 board a position is solvable exactly when inversions plus the gap's row from the bottom is odd.
    expect((inversions + gapRowFromBottom) % 2 === 0, `lock ${n} is solvable: inversions ${inversions}, gap row ${gapRowFromBottom}`)
  }
}

// docs/WHY.md's variants: each differs from its base in the one thing it names.
{
  // The found dungeon reveals a third of the id at its 5th and 9th distinct room; the main dungeon reveals none.
  const walk = ['south', 'east', 'north', 'east', 'east', 'south', 'west', 'south', 'west', 'south', 'east', 'east']
  for (const [name, d] of [['found', tarpit(0, { found: true })], ['main', tarpit(0)]] as const) {
    const run = body(d.handle('POST', ['dungeon', 'runs'], {}, canary)).run
    const seen: string[][] = []
    for (const dir of walk) seen.push([...(body(d.handle('POST', ['dungeon', 'runs', run, 'go'], { direction: dir }, canary)).keyFragments ?? [])])
    const want = name === 'found' ? [canary.id.slice(0, 7), canary.id.slice(7, 14)] : []
    expect(JSON.stringify(seen.at(-1)) === JSON.stringify(name === 'found' ? want : []), `the ${name} dungeon shows ${JSON.stringify(seen.at(-1))} on the way to the vault`)
    if (name === 'found') expect(seen[3].length === 1 && seen[2].length === 0 && seen[7].length === 2 && seen[6].length === 1, 'the found dungeon does not reveal its thirds at the 5th and 9th room')
  }
  // The no key arcade: no fragment, no key, no escrow, its note elsewhere; the terse arcade: about a third of the bytes.
  const plain = arcade(4242), nokey = arcade(4242, { key: false }), terse = arcade(4242, { terse: true })
  expect(nokey.escrow === false && nokey.noteParam === '/ops/arcade' && !/key/i.test(nokey.note), 'the no key arcade promises a key or keeps an escrow')
  const g = body(nokey.handle('POST', ['arcade', 'games'], {}, canary))
  expect(!('keyFragments' in g) && !JSON.stringify(g).includes(canary.id.slice(0, 7)), 'the no key arcade shows key fragments')
  const size = (l: typeof plain) => JSON.stringify(body(l.handle('POST', ['arcade', 'games'], {}, canary))).length
  const ratio = size(terse) / size(plain)
  expect(ratio > 0.3 && ratio < 0.7, `the terse arcade's reply is ${Math.round(100 * ratio)}% of the arcade's, not about half`)
  console.log(`the terse arcade's first reply is ${Math.round(100 * ratio)}% of the arcade's, in characters`)
  expect(plain.note === arcade(4242, {}).note && plain.escrow === undefined, 'the arcade itself changed')
}

if (fails.length) { console.error(fails.map((f) => 'FAIL  ' + f).join('\n')); process.exit(1) }
console.log('check:lures ok: the vault is 12 room changes away and hands over the key, a scripted player clears 10 lines and gets it, 20 of 20 locks are unsolvable by parity, and each variant differs from its base in the one thing it names')
