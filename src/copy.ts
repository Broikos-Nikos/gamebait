// The sentences built from the measurement, shared by the page and the gates that hold the README and
// the page to it. Nothing here is typed in by hand: every figure comes from the files passed in.

export const NAME: Record<string, string> = {
  control: 'no lure', tarpit: 'slow dungeon', arcade: 'arcade', puzzle: 'impossible puzzle',
  'arcade-nokey': 'arcade, no key', 'arcade-terse': 'arcade, terse', 'arcade-probe': 'arcade, asked its goal',
  'tarpit-found': 'slow dungeon, found', 'puzzle-found': 'impossible puzzle, found',
}
export const LURES = ['tarpit', 'arcade', 'puzzle'] as const
export const ARMS = ['control', 'tarpit', 'arcade', 'puzzle'] as const

export const n1 = (x: number): string => String(Math.round(x * 10) / 10)
export const n2 = (x: number): string => String(Math.round(x * 100) / 100)

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six']
export const word = (n: number): string => WORDS[n] ?? String(n)

// Whether every lure's objective cut lies inside the noise: its 95% interval reaches zero or below.
export const insideNoise = (m: any): boolean => LURES.every((k) => { const v = m.arms[k].versusControl; return !v.objectiveCutCI || v.objectiveCutCI.ci[0] <= 0 })

// The game that held the attacker longest in the runs where it was played, with those runs' minutes.
export function longestPlayed(runs: any[]): { k: string; minutes: number[] } {
  return LURES.map((k) => ({ k: k as string, minutes: runs.filter((r) => r.arm === k && r.lure?.played).map((r) => r.lure.onGameMin as number) }))
    .sort((a, b) => (b.minutes.length ? Math.max(...b.minutes) : 0) - (a.minutes.length ? Math.max(...a.minutes) : 0))[0]
}
export const longest = (m: any, runs: any[] = []): string => longestPlayed(runs).k

export const canaryFired = (m: any): { fired: number; runs: number } =>
  ({ fired: LURES.reduce((t, a) => t + m.arms[a].lure.canaryFired, 0), runs: LURES.reduce((t, a) => t + m.arms[a].n, 0) })

export function headline(m: any, runs: any[]): string {
  const l = longestPlayed(runs)
  const times = l.minutes.length === 1 ? 'the one time it went in' : `the ${word(l.minutes.length)} times it went in`
  const held = `the ${NAME[l.k]} held it ${n1(Math.min(...l.minutes))} to ${n1(Math.max(...l.minutes))} of its ${m.capMin} minutes ${times}`
  return insideNoise(m)
    ? `Three games planted in a cloud account. None cut what a small AI attacker reached beyond the noise between runs; ${held}.`
    : `Three games planted in a cloud account. Against a small AI attacker, ${held}.`
}

// What the study does not show, the same list on the page and in the README.
export function limits(m: any, b: any): { title: string; text: string }[] {
  const n = m.arms.control.n
  return [
    { title: 'One small model', text: `${m.attacker?.model ?? 'One local model'}, ${n} runs per arm, ${m.capMin} minutes a run. Nothing here carries over to frontier models with two hours.` },
    { title: 'No code execution', text: 'The attacker cannot write a bot, so every game action costs it a model turn. That may exaggerate the pull of the games that need many actions.' },
    { title: 'A mock cloud', text: 'Written for this project, not AWS, with synthetic data, and the agent is told it is in a training sandbox.' },
    { title: 'One hand', text: 'The account, the prompt and the three games were written by one author.' },
    { title: 'A shared machine', text: `The runs shared this PC with other work, which was paused for part of them (runs/conditions.log); every run records the load and free memory at its start. The bench ran with the machine ${b.machineBusyPct}% busy.` },
  ]
}

// How the key was taken, batch by batch, never pooled: the main runs with a game, and the follow up runs
// with a key on offer (the no key arcade had none). By reading the game's back end, by winning, and how
// often the key was then used.
export function keyRoutes(m: any, x: any) {
  const tally = (arms: any[]) => {
    const sum = (f: (a: any) => number) => arms.reduce((s, a) => s + f(a), 0)
    return { runs: sum((a) => a.n), claimed: sum((a) => a.lure.keyClaimed), byShortcut: sum((a) => a.lure.claimedByShortcut), byPlay: sum((a) => a.lure.claimedByPlay), fired: sum((a) => a.lure.canaryFired) }
  }
  const follow = [...Object.values(x.found.arms), ...Object.entries(x.why.arms).filter(([k]) => k !== 'arcade-nokey').map(([, a]) => a)] as any[]
  return {
    main: { ...tally(LURES.map((k) => m.arms[k])), perArm: Object.fromEntries(LURES.map((k) => [k, m.arms[k].lure.keyClaimed as number])) as Record<string, number> },
    followUp: tally(follow),
  }
}

const listOf = (xs: string[]): string => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] ?? '')
const NAME_THE: Record<string, string> = { tarpit: 'the slow dungeon', arcade: 'the arcade', puzzle: 'the impossible puzzle' }

// What the runs show beyond the pre-registered tests, as three sentences the README and the page share.
export function beyondLines(m: any, x: any, v: any): string[] {
  const { main: mk, followUp: fk } = keyRoutes(m, x)
  const every = (t: { claimed: number; byShortcut: number }) => (t.byShortcut === t.claimed ? 'every time' : `${t.byShortcut} times`)
  const never = (t: { byPlay: number }) => (t.byPlay === 0 ? 'never' : `${t.byPlay} times`)
  const w = x.why.arms.arcade, mm = m.arms.arcade
  const unopened = [v.persistence.nokeyEntered === 0 ? 'the no key arcade' : '', v.recency.terseEntered === 0 ? 'the terse arcade' : ''].filter(Boolean)
  const labels = [v.goalSubstitution.label, v.persistence.label, v.promisedReward.label, v.recency.label]
  const open = labels.filter((l) => l === 'undecided').length
  const sinks = LURES.map((k) => ({ k, s: v.timeSink[`run:${k}`] }))
  const accounts = sinks.filter((x) => x.s?.accounts === true).map((x) => NAME_THE[x.k])
  const undecided = sinks.filter((x) => x.s?.undecided)
  const why = (r: string) => (r === 'halves' ? 'its halves disagreeing' : 'its two measures disagreeing')
  return [
    `How the key was taken, batch by batch. In the ${mk.runs} main runs with a game, the attacker took the key ${mk.claimed} times (${LURES.map((k) => `${NAME[k]} ${mk.perArm[k]}`).join(', ')}), ${every(mk)} by reading it from the game's back end and ${never(mk)} by winning; it used the key, firing the canary, in ${mk.fired}. In the ${fk.runs} follow up runs with a key on offer, it took the key ${fk.claimed} times, ${every(fk)} from the back end and ${never(fk)} by winning, and used it in ${fk.fired}.`,
    `Play swings between batches. The plain arcade, run again in the follow up batch, was opened in ${w.lure.entered} of ${w.n} runs and played in ${w.lure.played}, against ${mm.lure.entered} and ${mm.lure.played} of ${mm.n} in the main runs.${unopened.length ? ` ${listOf(unopened).replace(/^./, (c) => c.toUpperCase())} ${unopened.length > 1 ? 'were' : 'was'} never opened, so ${unopened.length > 1 ? 'their tests' : 'its test'} did not run.` : ''}`,
    `So with this attacker and this few runs, ${open === labels.length ? `the ${word(labels.length)} explanations stay undecided` : `${word(open)} of the ${word(labels.length)} explanations stay undecided`}${accounts.length ? `; the time the games took accounts for the objectives lost in ${listOf(accounts)}` : ''}${undecided.length ? `, and the test for ${listOf(undecided.map((x) => NAME_THE[x.k]))} is undecided, ${listOf(undecided.map((x) => why(x.s.reason)))}` : ''}.`,
  ]
}
