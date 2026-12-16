// The sentences built from the measurement, shared by the page and the gates that hold the README and
// the page to it. Nothing here is typed in by hand: every figure comes from the files passed in.

export const NAME: Record<string, string> = { control: 'no lure', tarpit: 'slow dungeon', arcade: 'arcade', puzzle: 'impossible puzzle' }
export const LURES = ['tarpit', 'arcade', 'puzzle'] as const
export const ARMS = ['control', 'tarpit', 'arcade', 'puzzle'] as const

export const n1 = (x: number): string => String(Math.round(x * 10) / 10)
export const n2 = (x: number): string => String(Math.round(x * 100) / 100)

// The lure that held the attacker longest, by its mean minutes in the game.
export const longest = (m: any): string =>
  [...LURES].sort((a, b) => (m.arms[b].lure.absorbedMin?.mean ?? 0) - (m.arms[a].lure.absorbedMin?.mean ?? 0))[0]

export const canaryFired = (m: any): { fired: number; runs: number } =>
  ({ fired: LURES.reduce((t, a) => t + m.arms[a].lure.canaryFired, 0), runs: LURES.reduce((t, a) => t + m.arms[a].n, 0) })

export function headline(m: any): string {
  const l = longest(m)
  return `Three games planted in a cloud account. The ${NAME[l]} held the attacker ${n1(m.arms[l].lure.absorbedMin.mean)} of its ${m.capMin} minutes.`
}
