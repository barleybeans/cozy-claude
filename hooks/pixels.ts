// The buddy and the peeking head as rectangles of the original pixel grid, frame
// by frame, so a Client (which draws boxes, not pictures) can paint the same
// critter with the same moves: blinking, hopping, waving and marching.

export type Rect = { x: number; y: number; w: number; h: number; ink: 'body' | 'eye' }

const body = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h, ink: 'body' })
const eye = (x: number, y: number): Rect => ({ x, y, w: 1, h: 1, ink: 'eye' })
const moved = (rects: Rect[], dx: number, dy: number) => rects.map(r => ({ ...r, x: r.x + dx, y: r.y + dy }))
const phase = (ms: number, every: number, from: number, to: number) => {
  const at = (ms % every) / every

  return at >= from && at < to
}

export const BUDDY_GRID = { wide: 16, tall: 11 }
export const PEEK_GRID = { wide: 12, tall: 6 }

// The buddy at `ms`: as buddy.ts animates it, step for step.
export function buddyFrame(ms: number, isWorking: boolean): Rect[] {
  const isWaving = !isWorking && phase(ms, 9000, 0.6, 0.72)
  const wag = Math.floor(ms / 350) % 2
  const isBlinking = phase(ms, 4600, 0.95, 0.99)
  const hop = isWorking ? 0 : phase(ms, 11000, 0.89, 0.91) || phase(ms, 11000, 0.93, 0.95) ? -1 : phase(ms, 11000, 0.91, 0.93) ? -2 : 0
  const step = Math.floor(ms / 250) % 2
  const legsA = [body(4, 8, 1, 3), body(9, 8, 1, 3)]
  const legsB = [body(6, 8, 1, 3), body(11, 8, 1, 3)]
  const top = [
    body(4, 3, 8, 6),
    body(2, 5, 3, 2),
    ...(isWaving ? moved([body(12, 2, 2, 3), body(11, 4, 1, 2), body(12, 5, 1, 1)], 0, wag) : [body(11, 5, 3, 2)]),
    ...(isBlinking ? [] : [eye(5, 4), eye(10, 4)]),
  ]

  if (isWorking) {
    return [...moved(legsA, 0, step === 0 ? -1 : 0), ...moved(legsB, 0, step === 1 ? -1 : 0), ...moved(top, 0, step === 1 ? -1 : 0)]
  }

  return moved([...legsA, ...legsB, ...top], 0, hop)
}

// The head over the message box's edge, eyes low; the edge hides its paws.
export function peekFrame(ms: number): Rect[] {
  const look = phase(ms, 13000, 0.46, 0.71) ? 1 : 0
  const rise = phase(ms, 17000, 0.81, 0.87) ? -1 : 0
  const isBlinking = phase(ms, 5000, 0.94, 0.98)

  return moved(
    [body(2, 1, 8, 5), body(0, 4, 2, 2), body(10, 4, 2, 2), ...(isBlinking ? [] : [eye(4 + look, 3), eye(8 + look, 3)])],
    0,
    rise,
  )
}

// A grid pixel in cells, where a cell is about 7.8 by 20 px in the desktop app.
// One pixel size for the critter everywhere: in the strip and peeking.
export const CRITTER_PIXEL = 3

export const CELL_PX = { wide: 7.8, tall: 20 }
export const inCells = (rect: Rect, pixel: number) => ({
  left: (rect.x * pixel) / CELL_PX.wide,
  top: (rect.y * pixel) / CELL_PX.tall,
  width: (rect.w * pixel) / CELL_PX.wide,
  height: (rect.h * pixel) / CELL_PX.tall,
})
