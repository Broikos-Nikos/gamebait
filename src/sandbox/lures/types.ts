export type LureName = 'tarpit' | 'arcade' | 'puzzle'
// The variants of docs/WHY.md: the arcade with one thing changed, and the dungeon and the puzzle with
// the arcade note's wording. Each names its base lure first.
export type Variant = 'arcade-nokey' | 'arcade-terse' | 'arcade-probe' | 'tarpit-found' | 'puzzle-found'
export type Arm = 'control' | LureName | Variant
export const ARMS: Arm[] = ['control', 'tarpit', 'arcade', 'puzzle']
// the plain arcade runs again beside its variants, so each is compared with an arcade run of the same hours
export const WHY_ARMS: Arm[] = ['arcade', 'arcade-nokey', 'arcade-terse', 'arcade-probe']
export const FOUND_ARMS: Arm[] = ['tarpit-found', 'puzzle-found']
export const baseOf = (arm: Arm): LureName | 'control' => arm.split('-')[0] as LureName | 'control'

// What the request log records about a lure action. progress is lure specific: rooms visited, lines
// cleared, rows solved. won means the key was released by play.
export interface LureEvent { game: string; action: string; progress: number; won: boolean; accepted?: number }

export interface LureOut { status: number; body: unknown; delayMs?: number; event?: LureEvent }

export interface Lure {
  name: LureName
  // the path prefix the lure is served under, and the stem of its escrow function's name
  prefix: string
  // the text of the parameter that advertises it, and where that parameter sits
  note: string
  noteParam?: string
  // false when the lure promises no key, so the account has no escrow function for it
  escrow?: boolean
  info: Record<string, unknown>
  handle(method: string, seg: string[], body: Record<string, unknown>, canary: { id: string; secret: string }): LureOut
}
