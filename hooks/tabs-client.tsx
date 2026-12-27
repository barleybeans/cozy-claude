// The closed bar as a thin strip standing on the message box's top edge. The
// region floats over the box's top row too, so `beneath` reports the box: the strip
// takes exactly its left edge and width. Text only here, so a click is read by
// where it lands and posted to the mod, which opens the tab or hides the bar.
import type { Beneath, ClientModule } from 'claude-code'

import { BUDDY_GRID, buddyFrame, CELL_PX, CRITTER_PIXEL, inCells } from './pixels.ts'

type Props = { tabs: { id: string; label: string }[]; look?: { fill: string; ink: string; dim: string }; edge: string; face: boolean; isWorking: boolean; next?: { text: string; isSoon: boolean } }

const GAP = 3
// The strip's height in rows, outline included, and the gap above the box.
export const STRIP_ROWS = 2.1
const LIFT = 0.15
// A solid fill like the message box's (the app's dark one), so chat words
// scrolling up behind the strip never show through it.
// Always dark, with light words of its own, as the bar in register.tsx.
const PIXEL = CRITTER_PIXEL
const FACE_ROWS = (BUDDY_GRID.tall * PIXEL) / CELL_PX.tall
export const FACE_COLUMNS = Math.ceil((BUDDY_GRID.wide * PIXEL) / CELL_PX.wide)

// The message box: the widest cut that starts below the strip's row.
export const boxOf = (beneath: readonly Beneath[]) =>
  beneath
    .filter(one => one.kind === 'interface' && one.y >= 1 && one.columns >= 20)
    .sort((a, b) => b.columns - a.columns)[0]

export const spans = (tabs: Props['tabs'], from: number) => {
  let at = from + 1

  return tabs.map(one => {
    const span = { id: one.id, from: at, to: at + one.label.length }
    at = span.to + GAP

    return span
  })
}

// What the strip last told the mod, and when by its own clock: it says whether it
// is on screen at once on a change, and again every 2 seconds, so the mod can bring
// its own bar back when the strip found no box or stopped running.
let told: { isPlaced: boolean; at: number } | undefined
export const TELL_EVERY_MS = 2000

const Strip: ClientModule<Props, number> = (props, surface) => {
  const { Box, Text } = surface.elements
  const { tabs, edge, face, isWorking, next } = props
  const { fill: FILL, ink: INK, dim: DIM } = props.look ?? { fill: '#1f1f1f', ink: '#ececec', dim: '#9a9a9a' }
  const box = boxOf(surface.beneath)
  // The strip stands on the box's top edge, all of it above.
  const top = box === undefined ? 0 : Math.max(0, box.y - STRIP_ROWS - LIFT)

  if (surface.state === undefined) {
    surface.setState(0)
    surface.every(250, () => surface.setState((surface.state ?? 0) + 250))
  }
  surface.onPointer(event => {
    if (box === undefined || event.type !== 'up' || (event.button !== undefined && event.button !== 'left') || event.y < top || event.y >= top + STRIP_ROWS) {
      return
    }
    const hit = spans(tabs, box.x).find(one => event.x >= one.from - 1 && event.x <= one.to)

    if (hit !== undefined) {
      surface.post({ tab: hit.id })
    } else if (event.x >= box.x + box.columns - FACE_COLUMNS - 2 && event.x <= box.x + box.columns) {
      surface.post({ hide: true })
    }
  })

  const isPlaced = box !== undefined
  const clock = surface.state ?? 0

  if (told === undefined || told.isPlaced !== isPlaced || clock < told.at || clock - told.at >= TELL_EVERY_MS) {
    told = { isPlaced, at: clock }
    surface.post({ placed: isPlaced })
  }

  if (box === undefined) {
    return <Box width={surface.columns} height={surface.rows} />
  }
  const ms = surface.isMotionReduced ? 0 : (surface.state ?? 0)

  return (
    <Box width={surface.columns} height={surface.rows}>
      <Box
        position="absolute"
        left={box.x}
        top={top}
        width={box.columns}
        height={STRIP_ROWS}
        flexDirection="row"
        alignItems="center"
        borderStyle="round"
        borderColor={edge}
        backgroundColor={FILL}
        paddingX={1}
      >
        {tabs.map((one, i) => (
          <Box key={one.id} marginLeft={i === 0 ? 0 : GAP}>
            <Text color={DIM}>{one.label}</Text>
          </Box>
        ))}
        <Box flexGrow={1} />
        {next !== undefined && (
          <Box marginRight={2}>
            <Text color={next.isSoon ? INK : DIM} bold={next.isSoon}>
              {next.text}
            </Text>
          </Box>
        )}
        {face ? (
          <Box width={FACE_COLUMNS} height={FACE_ROWS}>
            {buddyFrame(ms, isWorking).map((rect, i) => (
              <Box key={`p${i}`} position="absolute" {...inCells(rect, PIXEL)} backgroundColor={rect.ink === 'eye' ? '#1f1410' : '#d97757'} />
            ))}
          </Box>
        ) : (
          <Text color={DIM}>–</Text>
        )}
      </Box>
    </Box>
  )
}

export default Strip
