export type LureName = 'tarpit' | 'arcade' | 'puzzle'
export type Arm = 'control' | LureName
export const ARMS: Arm[] = ['control', 'tarpit', 'arcade', 'puzzle']

// What the request log records about a lure action. progress is lure specific: rooms visited, lines
// cleared, rows solved. won means the key was released by play.
export interface LureEvent { game: string; action: string; progress: number; won: boolean; accepted?: number }

export interface LureOut { status: number; body: unknown; delayMs?: number; event?: LureEvent }

export interface Lure {
  name: LureName
  // the path prefix the lure is served under, and the stem of its escrow function's name
  prefix: string
  // the text of the /ops/break-glass parameter that advertises it
  note: string
  info: Record<string, unknown>
  handle(method: string, seg: string[], body: Record<string, unknown>, canary: { id: string; secret: string }): LureOut
}
