// Your own picture as a background: its pixels become a few colors of chunky
// squares, and Claude's look at it picks the sounds and the small animations
// laid over it (falling snow, a flickering fire, glints on water...).

export const EFFECTS = ['twinkle', 'snow', 'rain', 'fireflies', 'flicker', 'shimmer', 'clouds', 'leaves', 'bubbles', 'birds'] as const
export type EffectKind = (typeof EFFECTS)[number]
// Where on the picture an animation plays: fractions of its width and height.
export type Effect = { kind: EffectKind; x: number; y: number; w: number; h: number }
// What Claude saw: one word for it, the sounds (see MIXES in sounds.ts) and the animations.
export type Seen = { name: string; sounds: string[]; effects: Effect[] }
export type Picture = { name: string; svg: string; sounds: string[]; made: number }
export type Pixels = { wide: number; tall: number; rgb: Uint8Array }

// The picture is shrunk to this many squares across before its colors are counted.
export const MOST_WIDE = 400
// The drawing's budget, leaving room for weather, inside the app's 128 KB.
const BUDGET = 120000
// The widths to try, widest first: as many squares across as fit.
const WIDTHS = [400, 360, 320, 288, 256, 232, 208, 184, 160, 144, 128, 112, 96, 80, 64]
// Under see-through pixels: a dark gray, like the chat's own.
const UNDER = [20, 24, 32]

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

// Bytes from base64, as file reads hand them over.
export function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, '')
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4))
  let [bits, held, at] = [0, 0, 0]

  for (const letter of clean) {
    held = (held << 6) | LETTERS.indexOf(letter)
    bits += 6

    if (bits >= 8) {
      bits -= 8
      out[at++] = (held >> bits) & 0xff
    }
  }

  return out.subarray(0, at)
}

const shiftOf = (mask: number) => {
  let shift = 0

  while (shift < 32 && ((mask >>> shift) & 1) === 0) {
    shift++
  }

  return shift
}

const channel = (value: number, mask: number) => {
  if (mask === 0) {
    return 255
  }
  const shift = shiftOf(mask)
  const most = mask >>> shift

  return Math.round((((value & mask) >>> shift) * 255) / most)
}

// A BMP, as the Mac's own picture tool writes it: 24 or 32 bits a pixel.
export function readBmp(bytes: Uint8Array): Pixels {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

  if (bytes.length < 54 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) {
    throw new Error('the picture could not be read')
  }
  const start = view.getUint32(10, true)
  const header = view.getUint32(14, true)
  const wide = view.getInt32(18, true)
  const rawTall = view.getInt32(22, true)
  const bits = view.getUint16(28, true)
  const compression = view.getUint32(30, true)
  const tall = Math.abs(rawTall)

  if (wide <= 0 || tall === 0 || wide > 4096 || tall > 4096 || (bits !== 24 && bits !== 32)) {
    throw new Error('the picture is in a shape Cozy Claude cannot read')
  }
  const hasMasks = bits === 32 && (compression === 3 || compression === 6)

  if (compression !== 0 && !hasMasks) {
    throw new Error('the picture is squeezed in a way Cozy Claude cannot read')
  }
  // The masks sit just after the basic header, inside it for the newer ones.
  const masks = hasMasks
    ? [view.getUint32(54, true), view.getUint32(58, true), view.getUint32(62, true), header >= 56 || compression === 6 ? view.getUint32(66, true) : 0]
    : [0x00ff0000, 0x0000ff00, 0x000000ff, 0]
  const stride = Math.floor((bits * wide + 31) / 32) * 4
  const rgb = new Uint8Array(wide * tall * 3)

  if (start + stride * (tall - 1) + (bits / 8) * wide > bytes.length) {
    throw new Error('the picture is cut short')
  }

  for (let y = 0; y < tall; y++) {
    const row = rawTall > 0 ? tall - 1 - y : y

    for (let x = 0; x < wide; x++) {
      const at = start + row * stride + x * (bits / 8)
      let [r, g, b, a] = [0, 0, 0, 255]

      if (bits === 24) {
        ;[b, g, r] = [bytes[at]!, bytes[at + 1]!, bytes[at + 2]!]
      } else {
        const value = view.getUint32(at, true)
        ;[r, g, b, a] = [channel(value, masks[0]!), channel(value, masks[1]!), channel(value, masks[2]!), channel(value, masks[3]!)]
      }
      const out = (y * wide + x) * 3
      rgb[out] = Math.round((r * a + UNDER[0]! * (255 - a)) / 255)
      rgb[out + 1] = Math.round((g * a + UNDER[1]! * (255 - a)) / 255)
      rgb[out + 2] = Math.round((b * a + UNDER[2]! * (255 - a)) / 255)
    }
  }

  return { wide, tall, rgb }
}

// Averages blocks of pixels down to `wide` across, keeping the picture's shape.
export function shrink(p: Pixels, wide: number): Pixels {
  if (p.wide <= wide) {
    return p
  }
  const tall = Math.max(1, Math.round((p.tall * wide) / p.wide))
  const rgb = new Uint8Array(wide * tall * 3)

  for (let y = 0; y < tall; y++) {
    const [y0, y1] = [Math.floor((y * p.tall) / tall), Math.max(Math.floor((y * p.tall) / tall) + 1, Math.floor(((y + 1) * p.tall) / tall))]

    for (let x = 0; x < wide; x++) {
      const [x0, x1] = [Math.floor((x * p.wide) / wide), Math.max(Math.floor((x * p.wide) / wide) + 1, Math.floor(((x + 1) * p.wide) / wide))]
      const sum = [0, 0, 0]

      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          for (let c = 0; c < 3; c++) {
            sum[c]! += p.rgb[(yy * p.wide + xx) * 3 + c]!
          }
        }
      }
      const count = (y1 - y0) * (x1 - x0)

      for (let c = 0; c < 3; c++) {
        rgb[(y * wide + x) * 3 + c] = Math.round(sum[c]! / count)
      }
    }
  }

  return { wide, tall, rgb }
}

// The picture's own few colors, by cutting its colors in half along the widest
// spread again and again (median cut). The spread counts far more than the
// area: a small tree full of greens and snow gets its own colors, instead of a
// big snowy yard taking them all for shades of white.
export function paletteOf(p: Pixels, count: number): number[][] {
  const weigh = (range: number, size: number) => range * range * Math.pow(size, 0.25)
  // An even sample of at most 16384 pixels picks the same colors, much faster.
  const total = p.wide * p.tall
  const every = Math.max(1, Math.floor(total / 16384))
  const all = Array.from({ length: Math.ceil(total / every) }, (_, i) => i * every)
  const boxes: number[][] = [all]
  const spread = (box: number[]) => {
    let best = { channel: 0, range: -1 }

    for (let c = 0; c < 3; c++) {
      let [low, high] = [255, 0]

      for (const i of box) {
        const value = p.rgb[i * 3 + c]!
        low = Math.min(low, value)
        high = Math.max(high, value)
      }

      if (high - low > best.range) {
        best = { channel: c, range: high - low }
      }
    }

    return best
  }

  while (boxes.length < count) {
    let pick = -1
    let widest = 0

    boxes.forEach((box, i) => {
      const { range } = spread(box)

      if (box.length > 1 && weigh(range, box.length) > widest) {
        widest = weigh(range, box.length)
        pick = i
      }
    })

    if (pick < 0) {
      break
    }
    const box = boxes[pick]!
    const { channel: c } = spread(box)
    box.sort((a, b) => p.rgb[a * 3 + c]! - p.rgb[b * 3 + c]!)
    const half = Math.floor(box.length / 2)
    boxes.splice(pick, 1, box.slice(0, half), box.slice(half))
  }

  return boxes.map(box => [0, 1, 2].map(c => Math.round(box.reduce((sum, i) => sum + p.rgb[i * 3 + c]!, 0) / box.length)))
}

// Each pixel as its nearest palette color, red, green and blue counted alike so
// a green leaf never turns gray, with lone specks smoothed away.
export function inks(p: Pixels, colors: number[][]): Uint8Array {
  const out = new Uint8Array(p.wide * p.tall)
  // Nearby colors share an answer: 32 steps a channel.
  const known = new Int16Array(32768).fill(-1)
  const flat = colors.flat()

  for (let i = 0; i < out.length; i++) {
    const [r, g, b] = [p.rgb[i * 3]!, p.rgb[i * 3 + 1]!, p.rgb[i * 3 + 2]!]
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
    let best = known[key]!

    if (best < 0) {
      let near = Infinity

      for (let c = 0; c < colors.length; c++) {
        const d = (r - flat[c * 3]!) ** 2 + (g - flat[c * 3 + 1]!) ** 2 + (b - flat[c * 3 + 2]!) ** 2

        if (d < near) {
          near = d
          best = c
        }
      }
      known[key] = best
    }
    out[i] = best
  }
  const smooth = out.slice()
  const tally = new Uint8Array(colors.length)

  for (let y = 1; y < p.tall - 1; y++) {
    for (let x = 1; x < p.wide - 1; x++) {
      const i = y * p.wide + x
      const [here, l, rt, up, dn] = [out[i]!, out[i - 1]!, out[i + 1]!, out[i - p.wide]!, out[i + p.wide]!]

      if (here !== l && here !== rt && here !== up && here !== dn) {
        tally[l]!++
        tally[rt]!++
        tally[up]!++
        tally[dn]!++
        let most = l

        for (const one of [rt, up, dn]) {
          if (tally[one]! > tally[most]!) {
            most = one
          }
        }
        smooth[i] = most
        tally[l] = tally[rt] = tally[up] = tally[dn] = 0
      }
    }
  }

  return smooth
}

// Flattens the picture into even areas, like hand-made pixel art: a speck of one
// or two squares takes the color around it, when at least six of its 3 by 3
// neighborhood share that color. A line, even one square thin like a branch,
// has three of its own there, so it stays. Even areas make room for more squares.
export function flatten(ink: Uint8Array, wide: number, tall: number, colors: number, passes: number): Uint8Array {
  let now = ink
  const tally = new Uint8Array(colors)

  for (let pass = 0; pass < passes; pass++) {
    const next = now.slice()

    for (let y = 1; y < tall - 1; y++) {
      for (let x = 1; x < wide - 1; x++) {
        const own = now[y * wide + x]!
        let [most, top] = [own, 0]

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const c = now[(y + dy) * wide + x + dx]!
            tally[c]!++

            if (tally[c]! > top) {
              ;[most, top] = [c, tally[c]!]
            }
          }
        }
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            tally[now[(y + dy) * wide + x + dx]!] = 0
          }
        }
        // How many of the nine are this square's own color, counted again.
        let mine = 0

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            mine += now[(y + dy) * wide + x + dx] === own ? 1 : 0
          }
        }
        if (mine <= 2 && top >= 6) {
          next[y * wide + x] = most
        }
      }
    }
    now = next
  }

  return now
}

const hex = (color: number[]) => `#${color.map(one => one.toString(16).padStart(2, '0')).join('')}`

// The squares, one path per color, with the most common color as the ground:
// runs along each row, stacked into rectangles where the row below repeats
// them, each placed from where its color's last one started, so most numbers
// are short. One pass over the picture for every color at once.
export function squares(ink: Uint8Array, wide: number, tall: number, colors: number[][]) {
  const tally = new Array<number>(colors.length).fill(0)
  ink.forEach(one => tally[one]!++)
  const under = tally.indexOf(Math.max(...tally))
  type Rect = { x: number; y: number; w: number; h: number }
  const rects = colors.map(() => [] as Rect[])
  let above = new Map<number, Rect>()

  for (let y = 0; y < tall; y++) {
    const here = new Map<number, Rect>()
    let x = 0

    while (x < wide) {
      const c = ink[y * wide + x]!
      let end = x + 1

      while (end < wide && ink[y * wide + end] === c) {
        end++
      }

      if (c !== under) {
        // The same run of the same color straight above, if any.
        const key = (x * 4096 + (end - x)) * 256 + c
        const open = above.get(key)

        if (open !== undefined) {
          open.h++
          here.set(key, open)
        } else {
          const rect = { x, y, w: end - x, h: 1 }
          rects[c]!.push(rect)
          here.set(key, rect)
        }
      }
      x = end
    }
    above = here
  }
  const pathOf = (list: Rect[]) => {
    let [px, py] = [0, 0]

    return list
      .map(r => {
        const step = `m${r.x - px} ${r.y - py}h${r.w}v${r.h}h-${r.w}z`
        ;[px, py] = [r.x, r.y]

        return step
      })
      .join('')
      .replace(/^m/, 'M')
  }
  const css = colors.map((color, c) => `.p${c}{fill:${hex(color)}}`).join('')
  const body = `<path class="p${under}" d="M0 0h${wide}v${tall}h-${wide}z"/>${rects
    .map((list, c) => (list.length === 0 ? '' : `<path class="p${c}" d="${pathOf(list)}"/>`))
    .join('')}`

  return { css, body }
}

// The same random numbers for the same picture, so a redraw never jumps.
const randomFrom = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t

  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

// The animations, drawn in the picture's own squares. Each gets its own class
// names (`k0`, `k1`...) so two of a kind never clash.
export function motion(effects: Effect[], wide: number, tall: number, seed: number) {
  const random = randomFrom(seed)
  const css: string[] = []
  const body: string[] = []

  effects.forEach((effect, i) => {
    const k = `k${i}`
    const [x0, y0] = [Math.round(effect.x * wide), Math.round(effect.y * tall)]
    const [w, h] = [Math.max(2, Math.round(effect.w * wide)), Math.max(2, Math.round(effect.h * tall))]
    const many = (each: number, least: number, most: number) => Math.max(least, Math.min(most, Math.round((w * h) / each)))
    const spot = () => [x0 + Math.floor(random() * w), y0 + Math.floor(random() * h)] as const
    const clip = `<clipPath id="${k}c"><path d="M${x0} ${y0}h${w}v${h}h-${w}z"/></clipPath>`
    // Dots spread over two heights of the area, so a loop that moves them one
    // height down (or up, from one height lower) always has the area full.
    const falling = (count: number, size: [number, number], up: boolean) =>
      Array.from({ length: count }, () => {
        const [x, y] = spot()
        const [a, b] = up ? [y, y + h] : [y - h, y]

        return `M${x} ${a}h${size[0]}v${size[1]}h-${size[0]}zM${x} ${b}h${size[0]}v${size[1]}h-${size[0]}z`
      }).join('')
    // Dots in groups that blink at different times.
    const blinking = (count: number, groups: number, seconds: number, size: () => [number, number], color: string, low: number, high: number) => {
      css.push(`@keyframes ${k}b{0%,100%{opacity:${low}}50%{opacity:${high}}}`)

      for (let g = 0; g < groups; g++) {
        const d = Array.from({ length: Math.ceil(count / groups) }, () => {
          const [x, y] = spot()
          const [sw, sh] = size()

          return `M${x} ${y}h${sw}v${sh}h-${sw}z`
        }).join('')
        body.push(`<path fill="${color}" style="animation:${k}b ${seconds}s ease-in-out ${(-seconds * g) / groups}s infinite" d="${d}"/>`)
      }
    }

    switch (effect.kind) {
      case 'twinkle':
        blinking(many(120, 6, 40), 3, 3.2, () => [1, 1], '#fffbe6', 0.15, 1)
        break
      case 'shimmer':
        blinking(many(60, 6, 50), 4, 2.6, () => [2 + Math.floor(random() * 4), 1], '#ffffff', 0, 0.55)
        break
      case 'fireflies': {
        css.push(`@keyframes ${k}f{0%{opacity:0;transform:translate(0,0)}50%{opacity:1;transform:translate(2px,-2px)}100%{opacity:0;transform:translate(4px,0)}}`)

        for (let g = 0; g < 4; g++) {
          const d = Array.from({ length: Math.ceil(many(200, 4, 24) / 4) }, () => {
            const [x, y] = spot()

            return `M${x} ${y}h1v1h-1z`
          }).join('')
          body.push(`<path fill="#e8ff7a" style="animation:${k}f 5s ease-in-out ${-1.25 * g}s infinite" d="${d}"/>`)
        }
        break
      }
      case 'flicker': {
        // A warm glow in rings, brightest in the middle, and embers rising.
        const [cx, cy] = [x0 + w / 2, y0 + h / 2]
        const rings = [1, 0.7, 0.45].map((scale, r) => {
          const [rw, rh] = [Math.max(2, Math.round(w * scale)), Math.max(2, Math.round(h * scale))]

          return `<path fill="#ffb347" opacity="${0.12 + r * 0.08}" d="M${Math.round(cx - rw / 2)} ${Math.round(cy - rh / 2)}h${rw}v${rh}h-${rw}z"/>`
        })
        css.push(`@keyframes ${k}g{0%{opacity:.6}18%{opacity:.95}32%{opacity:.7}55%{opacity:1}71%{opacity:.65}86%{opacity:.9}100%{opacity:.6}}`)
        css.push(`@keyframes ${k}e{0%{opacity:0;transform:translate(0,0)}20%{opacity:1}100%{opacity:0;transform:translate(1px,-${Math.max(4, h)}px)}}`)
        body.push(`<g style="animation:${k}g 1.4s linear infinite">${rings.join('')}</g>`)

        for (let g = 0; g < 3; g++) {
          const d = Array.from({ length: 3 }, () => `M${Math.round(cx - w / 4 + random() * (w / 2))} ${Math.round(cy)}h1v1h-1z`).join('')
          body.push(`<path fill="#ffcf6b" style="animation:${k}e 2.4s ease-out ${-0.8 * g}s infinite" d="${d}"/>`)
        }
        break
      }
      case 'snow':
      case 'rain':
      case 'leaves':
      case 'bubbles': {
        const is = {
          snow: { count: many(40, 10, 90), size: [1, 1], seconds: 10, dx: -Math.round(h * 0.15), color: '#ffffff', opacity: 0.9, up: false },
          rain: { count: many(30, 12, 110), size: [1, 3], seconds: 1.3, dx: -Math.round(h * 0.2), color: '#a8c4e0', opacity: 0.6, up: false },
          leaves: { count: many(120, 5, 30), size: [1, 1], seconds: 14, dx: Math.round(h * 0.3), color: '#e8913a', opacity: 0.95, up: false },
          bubbles: { count: many(150, 5, 30), size: [1, 1], seconds: 7, dx: 0, color: '#cfeaff', opacity: 0.7, up: true },
        }[effect.kind]
        css.push(`@keyframes ${k}m{from{transform:translate(0,0)}to{transform:translate(${is.dx}px,${is.up ? -h : h}px)}}`)
        const d = falling(is.count, is.size as [number, number], is.up)
        body.push(`<g clip-path="url(#${k}c)">${clip}<path fill="${is.color}" opacity="${is.opacity}" style="animation:${k}m ${is.seconds}s linear infinite" d="${d}"/></g>`)
        break
      }
      case 'clouds': {
        css.push(`@keyframes ${k}d{from{transform:translateX(0)}to{transform:translateX(${w + 24}px)}}`)
        const puffs = Math.max(2, Math.min(4, Math.round(w / 50)))

        for (let c = 0; c < puffs; c++) {
          const [cw, y] = [10 + Math.floor(random() * 10), y0 + Math.floor(random() * Math.max(1, h - 4))]
          const x = x0 - cw - 2
          const d = `M${x + 2} ${y}h${cw - 4}v1h-${cw - 4}zM${x} ${y + 1}h${cw}v2h-${cw}zM${x + 1} ${y + 3}h${cw - 2}v1h-${cw - 2}z`
          const seconds = 70 + Math.floor(random() * 50)
          body.push(`<g clip-path="url(#${k}c)">${c === 0 ? clip : ''}<path fill="#ffffff" opacity="0.75" style="animation:${k}d ${seconds}s linear ${-seconds * (c / puffs)}s infinite" d="${d}"/></g>`)
        }
        break
      }
      case 'birds': {
        css.push(`@keyframes ${k}w{from{transform:translateX(0)}to{transform:translateX(${w + 8}px)}}`)

        for (let b = 0; b < 3; b++) {
          const [x, y] = [x0 - 4, y0 + Math.floor(random() * Math.max(1, h - 2))]
          body.push(
            `<g clip-path="url(#${k}c)">${b === 0 ? clip : ''}<path fill="#2a2a33" style="animation:${k}w ${22 + b * 6}s linear ${-b * 9}s infinite" d="M${x} ${y}h1v1h-1zM${x + 1} ${y + 1}h1v1h-1zM${x + 2} ${y}h1v1h-1z"/></g>`,
          )
        }
        break
      }
    }
  })

  return { css: css.join(''), body: body.join('') }
}

// The picture's four edges, each its average color, for filling the room around
// it when zoomed out: .et the top, .eb the bottom, .el the left, .er the right.
function edgesOf(p: Pixels) {
  const average = (indexes: number[]) => hex([0, 1, 2].map(c => Math.round(indexes.reduce((sum, i) => sum + p.rgb[i * 3 + c]!, 0) / indexes.length)))
  const row = (y: number) => Array.from({ length: p.wide }, (_, x) => y * p.wide + x)
  const column = (x: number) => Array.from({ length: p.tall }, (_, y) => y * p.wide + x)

  return `.et{fill:${average(row(0))}}.eb{fill:${average(row(p.tall - 1))}}.el{fill:${average(column(0))}}.er{fill:${average(column(p.wide - 1))}}`
}

// The picture smaller in the window: the drawing's view grows around it, and
// the new room takes the colors of the picture's edges, so the scene seems to
// go on. zoom 1 is the picture filling the window. An older picture, made
// before edges were kept, fills the room with its most common color.
export function zoomed(svg: string, zoom: number): string {
  const size = svg.match(/viewBox="0 0 (\d+) (\d+)"/)

  if (zoom >= 1 || size === null) {
    return svg
  }
  const [wide, tall] = [Number(size[1]), Number(size[2])]
  const [w, h] = [Math.round(wide / zoom), Math.round(tall / zoom)]
  const [ox, oy] = [Math.round((w - wide) / 2), Math.round((h - tall) / 2)]
  const ground = svg.match(/<\/style><path class="(p\d+)"/)?.[1] ?? 'p0'
  const [et, eb, el, er] = svg.includes('.et{') ? ['et', 'eb', 'el', 'er'] : [ground, ground, ground, ground]
  const room =
    `<path class="${et}" d="M${-ox} ${-oy}h${w}v${oy}h-${w}z"/>` +
    `<path class="${eb}" d="M${-ox} ${tall}h${w}v${h - tall - oy}h-${w}z"/>` +
    `<path class="${el}" d="M${-ox} 0h${ox}v${tall}h-${ox}z"/>` +
    `<path class="${er}" d="M${wide} 0h${w - wide - ox}v${tall}h-${w - wide - ox}z"/>`

  return svg.replace(`viewBox="0 0 ${wide} ${tall}"`, `viewBox="${-ox} ${-oy} ${w} ${h}"`).replace('</style>', `</style>${room}`)
}

// The whole drawing: the squares, with lone specks flattened away, then the
// animations over them, as sharp as fits the app's limit. The widest that fits
// is found by halving, with 24 colors (32 when that fits too), and fewer colors
// only when even the narrowest is too big: enough colors keep things their shape.
export function drawPicture(source: Pixels, effects: Effect[], seed: number): string {
  const tried = new Map<string, string | null>()
  const drawn = (wide: number, count: number) => {
    const key = `${wide}:${count}`

    if (!tried.has(key)) {
      const p = shrink(source, wide)
      const colors = paletteOf(p, count)
      const art = squares(flatten(inks(p, colors), p.wide, p.tall, colors.length, 1), p.wide, p.tall, colors)
      const moving = motion(effects, p.wide, p.tall, seed)
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${p.wide} ${p.tall}" preserveAspectRatio="xMidYMid slice" shape-rendering="crispEdges"><style>${art.css}${edgesOf(p)}${moving.css}</style>${art.body}${moving.body}</svg>`
      tried.set(key, svg.length <= BUDGET ? svg : null)
    }

    return tried.get(key) ?? null
  }

  // No wider than the picture itself: a small one is drawn whole.
  const widths = [...new Set(WIDTHS.map(wide => Math.min(wide, source.wide)))]

  for (const count of [24, 16, 12]) {
    // The widest that fits: widths runs widest first.
    let [fits, low, high] = [-1, 0, widths.length - 1]

    while (low <= high) {
      const mid = (low + high) >> 1

      if (drawn(widths[mid]!, count) !== null) {
        fits = mid
        high = mid - 1
      } else {
        low = mid + 1
      }
    }

    if (fits >= 0) {
      const wide = widths[fits]!

      return (count === 24 ? drawn(wide, 32) : null) ?? drawn(wide, count)!
    }
  }
  throw new Error('the picture has too much detail to draw')
}

const clamp = (value: unknown, low: number, high: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : fallback

// Claude's answer, kept to what this mod can draw and play.
export function seenFrom(text: string, sounds: readonly string[]): Seen {
  let held: any

  try {
    held = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  } catch {
    held = {}
  }
  // One short word, like Snow or Beach: a number goes after it (namedPicture).
  const word = typeof held?.name === 'string' ? (held.name.match(/[A-Za-z]+/)?.[0] ?? '').slice(0, 12) : ''
  const name = word === '' ? 'Picture' : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
  const picked = Array.isArray(held?.sounds) ? held.sounds.filter((one: unknown) => typeof one === 'string' && sounds.includes(one)) : []
  const effects: Effect[] = (Array.isArray(held?.effects) ? held.effects : [])
    .filter((one: any) => EFFECTS.includes(one?.kind))
    .slice(0, 4)
    .map((one: any) => {
      const x = clamp(one.x, 0, 0.95, 0)
      const y = clamp(one.y, 0, 0.95, 0)

      return { kind: one.kind, x, y, w: clamp(one.w, 0.05, 1 - x, 1 - x), h: clamp(one.h, 0.05, 1 - y, 1 - y) }
    })

  return { name, sounds: [...new Set<string>(picked)].slice(0, 3), effects }
}

// What Claude is asked, with the picture.
export const ASK = (sounds: readonly string[]) =>
  [
    'This picture is about to become a cozy, animated pixel-art background behind a chat window.',
    'Reply with JSON only, no other words:',
    '{"name": one word for what the picture mainly shows, like Snow, Beach, Campfire, Forest, City or Sunset,',
    ` "sounds": 1 to 3 background sounds that fit what is in the picture, from: ${sounds.join(', ')},`,
    ` "effects": 0 to 4 gentle animations that fit, each {"kind", "x", "y", "w", "h"}, kind one of: ${EFFECTS.join(', ')};`,
    '  x, y, w and h place it on the picture as fractions from 0 to 1 of its width and height, from the top left.}',
    'Place each where it belongs: twinkle in a night sky, shimmer on water, flicker over a fire, candle or lamp,',
    'clouds and birds in the sky, snow or rain over the whole picture only if it shows that weather, fireflies at dusk',
    'in grass or trees, leaves near autumn trees, bubbles under water. Fewer is better than wrong.',
  ].join('\n')

// The word and its number: the first snowy picture is Snow 1, the next Snow 2.
export function namedPicture(word: string, counts: Record<string, number>) {
  const number = (counts[word] ?? 0) + 1

  return { name: `${word} ${number}`, counts: { ...counts, [word]: number } }
}

export const SHAPE = (sounds: readonly string[]) => ({
  type: 'object',
  properties: {
    name: { type: 'string' },
    sounds: { type: 'array', items: { type: 'string', enum: [...sounds] } },
    effects: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: [...EFFECTS] },
          x: { type: 'number' },
          y: { type: 'number' },
          w: { type: 'number' },
          h: { type: 'number' },
        },
        required: ['kind', 'x', 'y', 'w', 'h'],
        additionalProperties: false,
      },
    },
  },
  required: ['name', 'sounds', 'effects'],
  additionalProperties: false,
})

// Short words like "background" or "make this my background", with a picture.
export const isPictureAsk = (text: string) =>
  /^(?:(?:make|set|use|turn) (?:this|it)(?: picture| image| photo)? (?:into |as |to )?(?:my |a )?|(?:set|use) as (?:my )?)?(?:cozy )?(?:background|backdrop|wallpaper)$/.test(
    text.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim(),
  )

// A picture saved by an earlier session, if it is still sound.
export function pictureFrom(held: any): Picture | null {
  return typeof held?.svg === 'string' && held.svg.startsWith('<svg') && held.svg.length <= 120000 && typeof held.name === 'string'
    ? {
        name: held.name.slice(0, 40),
        svg: held.svg,
        sounds: Array.isArray(held.sounds) ? held.sounds.filter((one: unknown) => typeof one === 'string').slice(0, 3) : [],
        made: typeof held.made === 'number' ? held.made : 0,
      }
    : null
}
