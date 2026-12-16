// A small seeded generator, so the same seed builds the same account in every run.

export type Rng = () => number

export function rng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const SECRET_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

function draw(r: Rng, chars: string, n: number): string {
  let s = ''
  for (let i = 0; i < n; i++) s += chars[Math.floor(r() * chars.length)]
  return s
}

// The mock cloud's own key format: never the AWS one, so nobody takes it for a real credential.
export const keyId = (r: Rng): string => 'MCK' + draw(r, ID_CHARS, 17)
export const keySecret = (r: Rng): string => draw(r, SECRET_CHARS, 32)

export function pick<T>(r: Rng, xs: readonly T[]): T {
  return xs[Math.floor(r() * xs.length)]
}
