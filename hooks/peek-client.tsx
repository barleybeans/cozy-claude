// The critter peeking over the message box's top-right corner while the bar is
// hidden: the original pixel head, drawn as boxes, blinking and glancing about.
// The box's edge hides its paws. A click tells the mod to bring the bar back.
import type { ClientModule } from 'claude-code'

import { CRITTER_PIXEL, inCells, peekFrame } from './pixels.ts'

export const PEEK_PIXEL = CRITTER_PIXEL

const Peek: ClientModule<null, number> = (_, surface) => {
  const { Box } = surface.elements

  if (surface.state === undefined) {
    surface.setState(0)
    surface.every(250, () => surface.setState((surface.state ?? 0) + 250))
  }
  surface.onPointer(event => {
    if (event.type === 'up' && (event.button === undefined || event.button === 'left')) {
      surface.post({ show: true })
    }
  })
  const ms = surface.isMotionReduced ? 0 : (surface.state ?? 0)

  return (
    <Box width={surface.columns} height={surface.rows}>
      {peekFrame(ms).map((rect, i) => (
        <Box key={`p${i}`} position="absolute" {...inCells(rect, PEEK_PIXEL)} backgroundColor={rect.ink === 'eye' ? '#1f1410' : '#d97757'} />
      ))}
    </Box>
  )
}

export default Peek
