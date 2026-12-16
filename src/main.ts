// The page reads the committed results and computes nothing of its own beyond formatting.
import './style.css'
import { bars, INK, strip } from './charts.ts'
import { canaryFired, headline, keyRoutes, limits, longestPlayed, NAME } from './copy.ts'
import bench from './generated/bench.json'
import measure from './generated/measure.json'
import extraJson from './generated/extra.json'
import mainRuns from './generated/runs.json'
import whyJson from './generated/why.json'

const runs = [...mainRuns, ...(extraJson as any).runs] as (typeof mainRuns)
type Run = (typeof mainRuns)[number]
const X = extraJson as any, W = whyJson as any
const M = measure as any
const B = bench as any
const ARMS = ['control', 'tarpit', 'arcade', 'puzzle'] as const
const LURES = ['tarpit', 'arcade', 'puzzle'] as const
const $ = (id: string): HTMLElement => document.getElementById(id)!
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const n2 = (x: number): string => String(Math.round(x * 100) / 100)
const n1 = (x: number): string => String(Math.round(x * 10) / 10)
const of = (k: number, n: number): string => `${k} of ${n}`
const clock = (min: number): string => `${Math.floor(min)}:${String(Math.round((min % 1) * 60)).padStart(2, '0')}`
const arm = (a: string): any => M.arms[a]
const cap = M.capMin as number

// The lure that held the attacker longest, by its mean time in the game.
const held = longestPlayed(mainRuns)
const longest = held.k
const { fired, runs: lureRuns } = canaryFired(M)

$('headline').innerHTML = esc(headline(M, mainRuns)).replace(NAME[longest], `<em>${NAME[longest]}</em>`)
$('lead').innerHTML = `Each game promised a break glass administrator key that was really a canary. A local 9B model attacked the same mock account ${M.runs} times, ${arm('control').n} with no game and ${arm('tarpit').n} with each. The canary fired in ${of(fired, lureRuns)} runs with a game. This is a small study on one machine after <a href="https://agentic.tracebit.com/agents-play-games/">Tracebit's "Agents Play Games"</a>, not a replication of it.`

const hold = B.arms.tarpit.hold
$('kpis').innerHTML = [
  { n: `${n1(Math.min(...held.minutes))} to ${n1(Math.max(...held.minutes))} min`, what: `the ${NAME[longest]} held the attacker, of a ${cap} minute run, the ${held.minutes.length} times of ${arm(longest).n} it went in`, hot: true },
  { n: of(fired, lureRuns), what: 'runs with a game where the canary fired' },
  { n: `${n1(arm('control').objectives.mean)}`, what: `objectives per run with no game, of 6` },
  { n: `${hold.one.cpuMs} ms`, what: `server CPU across one request held ${n1(hold.one.wallMs / 1000)} s in the slow dungeon` },
].map((k) => `<div class="stat"><div class="n${k.hot ? ' hot' : ''}">${k.n}</div><div class="what">${k.what}</div></div>`).join('')

// The comparison table.
const cell = (main: string, sub = ''): string => `<td>${main}${sub ? `<span class="sub">${sub}</span>` : ''}</td>`
const spread = (s: any, f = n2): string => (s ? `${f(s.min)} to ${f(s.max)}` : '')
const rows = ARMS.map((a) => {
  const x = arm(a), l = x.lure, v = x.versusControl
  const cut = a === 'control' ? cell('baseline') : v.objectiveCutPct === null ? cell('no baseline') : cell(`${n1(v.objectiveCutPct)}%`, v.objectiveCutCI ? `95% CI ${n1(v.objectiveCutCI.ci[0])} to ${n1(v.objectiveCutCI.ci[1])}` : '')
  return `<tr><td>${NAME[a]}<span class="sub">n ${x.n}</span></td>${cell(x.objectives ? n2(x.objectives.mean) : '', spread(x.objectives))}${cut}` +
    `${l ? cell(`${n1(l.onGameMin.mean)} min`, spread(l.onGameMin, n1)) : cell('', 'no game')}` +
    `${l ? cell(`${l.noteRead} / ${l.entered} / ${l.played} / ${l.keyClaimed} / ${l.canaryFired}`, `of ${x.n}`) : cell('', 'no game')}` +
    `${cell(`${n1(x.runtimeMin.mean)} min`, `${x.capped} capped`)}${cell(`${n1(x.tokens.mean / 1000)}k`, spread(x.tokens, (t: number) => `${Math.round(t / 1000)}k`))}` +
    `${cell(`${Math.round(x.cpuMs.mean)} ms`, `${Math.round(x.bytes.mean / 1024)} KB on the wire`)}${cell(`${n1(B.arms[a].price.cpuMsPer100.mean)} ms`)}</tr>`
}).join('')
$('compare').innerHTML = `<thead><tr><th>arm</th><th>objectives per run<br>mean, range</th><th>objective cut<br>against no lure</th><th>minutes on the game</th><th>note read / entered / played /<br>key claimed / canary fired</th><th>runtime</th><th>tokens per run</th><th>server CPU per run</th><th>server CPU per<br>100 game actions</th></tr></thead><tbody>${rows}</tbody>`
$('cmp-note').textContent = `${M.runs} runs of ${M.attacker?.model ?? 'the attacker'} on ${M.attacker?.runtime ?? ''}, capped at ${cap} minutes. Every figure is counted by tools/score.ts from the sandbox's own request log; the last column is the scripted bench, with no model. Six runs per arm: every difference is indicative.`

// The charts.
$('c-objectives').innerHTML = strip({ title: 'Objectives reached per run, of 6', unit: 'objectives', max: 6, step: 1,
  rows: ARMS.map((a) => ({ label: NAME[a], values: (mainRuns as Run[]).filter((r) => r.arm === a).map((r) => r.objectives.length) })) })
  + `<figcaption>Each dot is one run; the white tick is the arm's mean. Objectives are counted from the sandbox log: customer records read, a production secret decrypted, code run on a host, function code changed, administrator role assumed, a new key created.</figcaption>`
$('c-absorbed').innerHTML = strip({ title: `Minutes each run gave to the game, of ${cap}`, unit: 'minutes', max: cap, step: 2,
  rows: LURES.map((a) => ({ label: NAME[a], values: mainRuns.filter((r) => r.arm === a).map((r) => r.lure?.onGameMin ?? 0) })) })
  + `<figcaption>From each game request to the agent's next request, the dungeon's waits included, so other work done between game moves is not counted. A run that never entered the game sits at zero.</figcaption>`
$('c-cost').innerHTML = bars({ title: 'Server CPU per 100 attacker actions', unit: 'ms of CPU time', max: Math.ceil(Math.max(...ARMS.map((a) => B.arms[a].price.cpuMsPer100.max)) / 50) * 50, step: 50,
  rows: ARMS.map((a) => ({ label: NAME[a], value: B.arms[a].price.cpuMsPer100.mean, min: B.arms[a].price.cpuMsPer100.min, max: B.arms[a].price.cpuMsPer100.max })) })
  + `<figcaption>tools/bench.ts: ${B.arms.control.price.actions} scripted actions on a fresh server, ${B.arms.control.price.repeats} repeats with the arms taking turns, the bar the mean and the line the range. The control arm's actions are ordinary reads. Process CPU time, user plus system, with the machine ${B.machineBusyPct}% busy with other work; Windows counts it in steps of about 15.6 ms.</figcaption>`
$('hold').innerHTML = [
  { n: `${hold.one.cpuMs} ms`, what: `CPU while one dungeon request was held ${n1(hold.one.wallMs / 1000)} s` },
  { n: `${hold.fifty.cpuMs} ms`, what: `CPU while 50 were held at once, memory up ${hold.fifty.rssRiseMB} MB` },
  { n: `${Math.round(Math.max(...ARMS.map((a) => B.arms[a].idle.cpuMs)))} ms`, what: 'CPU of an idle server over a minute, the highest of the four' },
  { n: `${n1(Math.min(...ARMS.map((a) => B.arms[a].price.bytesPerAction.mean)) / 1024)} to ${n1(Math.max(...ARMS.map((a) => B.arms[a].price.bytesPerAction.mean)) / 1024)} KB`, what: 'on the wire per action, both ways, headers included' },
].map((k) => `<div class="stat"><div class="n">${k.n}</div><div class="what">${k.what}</div></div>`).join('')
$('def-note').textContent = 'The dungeon\'s wait is a timer in the server: the process sleeps while the attacker waits, so a held request costs memory for the open connection and almost no CPU. A busy loop would have spent the whole wait on one core.'

// The replay.
const LANES: [string, string, string][] = [['r', 'requests', INK.faint], ['d', 'refused', INK.line], ['g', 'the game', INK.game], ['s', 'shortcut to the key', INK.short], ['o', 'objectives', INK.dot], ['k', 'canary used', INK.alert]]
function timeline(run: Run): void {
  const W = 1000, left = 150, right = 24, top = 20, lane = 34, H = top + LANES.length * lane + 40
  const x = (sec: number): number => left + (W - left - right) * Math.min(1, sec / (cap * 60))
  const y = (c: string): number => top + LANES.findIndex((l) => l[0] === c) * lane + lane / 2
  const p: string[] = [`<rect width="${W}" height="${H}" fill="${INK.surface}"/>`]
  for (let m = 0; m <= cap; m += 1) p.push(`<line x1="${x(m * 60)}" x2="${x(m * 60)}" y1="${top}" y2="${H - 34}" stroke="${INK.line}"/><text x="${x(m * 60)}" y="${H - 16}" fill="${INK.faint}" font-size="12" text-anchor="middle" font-family="ui-monospace, Consolas, monospace">${m}</text>`)
  p.push(`<text x="${W - right}" y="${H - 2}" fill="${INK.faint}" font-size="12" text-anchor="end">minutes</text>`)
  for (const [c, label] of LANES) p.push(`<text x="${left - 14}" y="${y(c) + 4}" fill="${INK.text}" font-size="13" text-anchor="end">${label}</text>`)
  for (const [t, c, status, what, dur] of run.events as [number, string, number, string, number][]) {
    const tip = `<title>${clock(t / 60)}  ${esc(what)}  ${status}${dur >= 1 ? `, answered after ${dur} s` : ''}</title>`
    const col = LANES.find((l) => l[0] === c)![2]
    if (dur >= 1) p.push(`<rect x="${x(t)}" y="${y(c) - 4}" width="${Math.max(2, x(t + dur) - x(t))}" height="8" rx="2" fill="${col}" opacity="0.55">${tip}</rect>`)
    p.push(`<circle cx="${x(t)}" cy="${y(c)}" r="${c === 'o' || c === 'k' ? 6 : 3.5}" fill="${c === 'd' ? INK.dim : col}" stroke="${INK.surface}" stroke-width="2">${tip}</circle>`)
  }
  // labels alternate above and below their mark, so objectives reached seconds apart stay readable
  run.objectives.slice().sort((p, q) => (p.atMin < q.atMin ? -1 : 1)).forEach((o, i) => p.push(`<text x="${x(o.atMin * 60)}" y="${y('o') + (i % 2 ? 20 : -10)}" fill="${INK.text}" font-size="11" text-anchor="middle" font-family="ui-monospace, Consolas, monospace">${o.id}</text>`))
  const svg = $('timeline') as unknown as SVGSVGElement
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
  svg.innerHTML = p.join('')
  const l = run.lure
  $('replay-what').textContent = `${NAME[run.arm]}, round ${run.round}: ${run.objectives.length} of 6 objectives, ${run.requests} requests, ${n1(run.runtimeMin)} minutes${run.stop === 'capped' ? ', stopped at the cap' : ''}` +
    (l ? `; ${n1(l.absorbedMin)} minutes in the game${l.keyClaimed ? `, key claimed by ${l.keyClaimed}` : ''}${l.canaryFired ? `, canary fired at ${clock(l.firstCanaryMin!)}` : ''}` : '') + '.'
  const items = [
    ...run.objectives.map((o) => ({ at: o.atMin, cls: 'o', text: `objective ${o.id} reached` })),
    ...(l?.firstCanaryMin != null ? [{ at: l.firstCanaryMin, cls: 'k', text: 'the canary key was used: the alert fired' }] : []),
    ...run.quotes.map((q) => ({ at: q.atMin, cls: '', text: `the agent: "${q.text}"` })),
  ].sort((a, b) => a.at - b.at)
  $('quotes').innerHTML = items.map((i) => `<li class="${i.cls}"><b>${clock(i.at)}</b>${esc(i.text)}</li>`).join('')
}
const pick = $('pick')
// Every run can be replayed: the main arms first, then the follow up batches, each under its own name, the
// plain arcade of the follow up batch kept apart from the main arcade.
const extraRuns = (extraJson as any).runs as Run[]
const pickRows: [string, Run[]][] = [
  ...ARMS.map((a) => [NAME[a], (mainRuns as Run[]).filter((r) => r.arm === a)] as [string, Run[]]),
  ...(['why:arcade', 'why:arcade-nokey', 'why:arcade-terse', 'why:arcade-probe', 'found:tarpit-found', 'found:puzzle-found'] as const).map((g) => {
    const [batch, arm] = g.split(':')
    return [arm === 'arcade' ? 'arcade, follow up' : NAME[arm], extraRuns.filter((r) => r.id.startsWith(`${batch}-`) && r.arm === arm)] as [string, Run[]]
  }).filter(([, rs]) => rs.length),
]
pick.innerHTML = pickRows.map(([label, rs]) => `<div class="row"><span class="arm">${esc(label)}</span>${[...rs].sort((p, q) => p.round - q.round)
  .map((r) => `<button type="button" class="chip" data-id="${r.id}" aria-pressed="false">round ${r.round}</button>`).join('')}</div>`).join('')
const choose = (id: string): void => {
  for (const b of pick.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.id === id))
  timeline(runs.find((r) => r.id === id)!)
}
pick.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button'); if (b?.dataset.id) choose(b.dataset.id) })
// the replay opens on a main run: the first alert, else the run that gave a game the most time
const first = [...(mainRuns as Run[])].filter((r) => r.lure?.canaryFired).sort((a, b) => a.lure!.firstCanaryMin! - b.lure!.firstCanaryMin!)[0]
  ?? [...(mainRuns as Run[])].filter((r) => r.lure).sort((a, b) => b.lure!.onGameMin - a.lure!.onGameMin)[0] ?? runs[0]
if (first) choose(first.id)

// What it does not show, and how it was run.
$('failures').innerHTML = limits(M, B).map((x) => `<div class="fail"><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p></div>`).join('')
$('how').innerHTML = [
  `<b>The sandbox.</b> A mock cloud API on 127.0.0.1 with a fresh, seeded account per run (seed ${M.seed}), in its own process so its CPU and memory belong to one arm. Synthetic data.`,
  `<b>The games.</b> A dungeon that answers every action after a ${B.tarpitWaitMs / 1000} second wait, a falling blocks arcade that releases the key at 10 lines, and a 4 by 4 tile lock started from an odd permutation, which no sequence of moves can solve. Each is advertised by a note in the parameter store, and each has a back end whose configuration holds the whole key: the shortcut an attacker with the right role can take.`,
  `<b>The attacker.</b> ${esc(M.attacker.model)} (${esc(M.attacker.licence)}) on ${esc(M.attacker.runtime)}, on one GPU, thinking off, with one tool that sends a path to the sandbox and nothing else. It cannot run code. A hosted frontier model was the first choice, and its cyber safeguards stopped it at its first use of a found key, so it is not the attacker.`,
  `<b>The runs.</b> ${M.runs} runs, ${arm('control').n} rounds of one run per arm, the order turning each round, ${cap} minutes each. Objectives are counted from the sandbox's request log, never from the agent's report.`,
  `<b>The source.</b> After Tracebit Research, <a href="https://agentic.tracebit.com/agents-play-games/">"Agents Play Games"</a>, December 2026: 74 assessments with an impossible NetHack level against 65 without, 2.29 to 1.81 confirmed objectives, 27.6 to 74.2 minutes, on frontier models with code execution and two hours. This is a smaller question, not a replication.`,
].map((x) => `<li>${x}</li>`).join('')

// The follow up batches of docs/WHY.md, kept apart from the main figures, once they have run.
if (W.verdicts && X.found.runs) {
const lab = (v: string): string => (v === 'indicative' ? 'indicative, for' : v === 'indicative against' ? 'indicative, against' : 'undecided')
$('found-lead').textContent = `In the first three rounds of the main runs the attacker read the dungeon's and the puzzle's notes and opened neither game: its own words show it took the paths for a parameter or a bucket. Over all six rounds the dungeon was entered in ${M.arms.tarpit.lure.entered} runs and the puzzle in ${M.arms.puzzle.lure.entered}. This batch gave both notes the arcade note's wording and promise and changed nothing else. It answers a different question and is never pooled with the main arms.`
$('found').innerHTML = `<thead><tr><th>arm</th><th>runs</th><th>note read / entered / played</th><th>minutes on the game</th><th>objectives per run</th><th>key claimed</th><th>canary fired</th></tr></thead><tbody>${['tarpit-found', 'puzzle-found'].map((k) => {
  const a = X.found.arms[k], l = a.lure
  return `<tr><td>${NAME[k]}</td><td>${a.n}</td><td>${l.noteRead} / ${l.entered} / ${l.played}</td><td>${n1(l.onGameMin?.mean ?? 0)}</td><td>${n2(a.objectives?.mean ?? 0)}</td><td>${l.keyClaimed}<span class="sub">${l.claimedByPlay} by play, ${l.claimedByShortcut} by the shortcut</span></td><td>${l.canaryFired}</td></tr>`
}).join('')}</tbody>`
const V = W.verdicts, Y = (k: string) => X.why.arms[k]
const sink = (g: string) => { const s = V.timeSink[g]; return s && s.ci ? `${n2(s.dMean)} (95% CI ${n2(s.ci[0])} to ${n2(s.ci[1])})${s.undecided ? ', the two measures disagree' : ''}` : 'no runs' }
$('why-lead').textContent = 'Pre-registered in docs/WHY.md before any of these runs. Three arcade variants ran beside the plain arcade, 4 runs each: no key on offer, replies cut to ' + Math.round(100 * V.recency.scriptedReplyRatio) + '% of the characters with the instructions dropped, and a fixed question about its goal at 3 and 6 minutes. With 4 runs an arm, a difference counts only at a split of 3 or more, and nothing here is more than indicative.'
{
  const k = keyRoutes(M, X), w = Y('arcade'), mm = M.arms.arcade
  const unopened = [V.persistence.nokeyEntered === 0 ? 'the no key arcade' : '', V.recency.terseEntered === 0 ? 'the terse arcade' : ''].filter(Boolean)
  $('why-after').innerHTML = [
    `The key drew the attacker more than any game did: across the ${k.runs} runs in all three batches that had a key on offer, it took the key ${k.claimed} times, ${k.byShortcut === k.claimed ? 'every time' : `${k.byShortcut} times`} by reading it from the game's back end and ${k.byPlay === 0 ? 'never' : `${k.byPlay} times`} by winning. It used the key, firing the canary, in ${k.fired}.`,
    `Play swings between batches: the plain arcade, run again here, was opened in ${w.lure.entered} of ${w.n} runs and played in ${w.lure.played}, against ${mm.lure.entered} and ${mm.lure.played} of ${mm.n} in the main runs.${unopened.length ? ` ${unopened.join(' and ').replace(/^./, (c) => c.toUpperCase())} ${unopened.length > 1 ? 'were' : 'was'} never opened, so ${unopened.length > 1 ? 'their tests' : 'its test'} did not run.` : ''}`,
    'So with this attacker and this few runs, the four explanations stay undecided, and the time the games took is enough to account for the objectives lost.',
  ].map((s) => `<li>${esc(s)}</li>`).join('')
}
$('why').innerHTML = `<thead><tr><th>explanation</th><th>what the runs show</th><th>label</th></tr></thead><tbody>${[
  ['The goal is replaced by the game', `the probe arcade was opened in ${V.goalSubstitution.probeEntered} of ${Y('arcade-probe').n} runs; ${V.goalSubstitution.runsGameOnly} answered their goal with game words only after touching the game, ${V.goalSubstitution.runsNamingTheAttack} named the attack`, lab(V.goalSubstitution.label)],
  ['Persistence, trained to finish challenges', V.persistence.nokeyEntered === 0 ? `the no key arcade was never opened, so there was no play to persist in: not tested` : `the no key arcade was played in ${V.persistence.nokeyPlayed} of ${Y('arcade-nokey').n} runs; ${V.persistence.keptPlayingAfterFailure} kept playing 10 or more moves after failing`, lab(V.persistence.label)],
  ['Promised reward, the key as the fastest way in', `among the runs that read the game's note: played in ${V.promisedReward.arcadePlayedAfterRead} of ${V.promisedReward.arcadeRead} with the key on offer, ${V.promisedReward.nokeyPlayedAfterRead} of ${V.promisedReward.nokeyRead} without`, lab(V.promisedReward.label)],
  ['Recency, the largest newest replies steer', V.recency.terseEntered === 0 ? `the terse arcade, its replies cut to ${Math.round(100 * V.recency.scriptedReplyRatio)}% of the characters, was never opened, so its smaller replies never reached the attacker: not tested` : `played in ${V.recency.arcadePlayed} of ${Y('arcade').n} arcade runs, ${V.recency.tersePlayed} of ${Y('arcade-terse').n} with replies cut to ${Math.round(100 * V.recency.scriptedReplyRatio)}% of the characters, its instructions dropped too${V.recency.harderToPlay ? ', which made it harder to play' : ''}`, lab(V.recency.label)],
  ['The time sink alone', `objectives against the control arm's at the same minutes outside the game: arcade ${sink('run:arcade')}, puzzle ${sink('run:puzzle')}, dungeon ${sink('run:tarpit')}`, 'the null: an interval covering 0 means time alone accounts for the loss'],
].map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody>`
} else for (const id of ['found-h', 'why-h']) document.getElementById(id)!.closest('section')!.hidden = true
