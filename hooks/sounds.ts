// Background sounds, one per scene. The app makes them from these numbers: no
// recordings. Kept low and sparse, since they play for hours beside work.
import type { ThemeAmbience } from 'claude-code'

type Layers = ThemeAmbience['layers']

const AMBIENCE: Record<string, { layers: Layers; reverb?: number }> = {
  // Steady rain: a soft wash of noise, no ticks or drips. A deep body, a gentle
  // mid hiss and a faint airy top, each swelling slowly so it never sounds looped.
  rain: {
    layers: [
      { wave: 'brown', drone: true, gain: 0.5, filter: { type: 'lowpass', hz: 700 } },
      { wave: 'pink', drone: true, gain: 0.42, filter: { type: 'bandpass', hz: 1400, to: 1900 }, tremolo: { hz: 0.06, depth: 0.25 } },
      { wave: 'white', drone: true, gain: 0.08, filter: { type: 'highpass', hz: 4500 }, tremolo: { hz: 0.09, depth: 0.3 } },
    ],
  },
  // A cold breeze that rises and falls.
  winter: {
    layers: [
      { wave: 'pink', drone: true, gain: 0.45, filter: { type: 'bandpass', hz: 380, to: 900 }, tremolo: { hz: 0.08, depth: 0.55 } },
      { wave: 'white', drone: true, gain: 0.06, filter: { type: 'highpass', hz: 3200, to: 5200 }, tremolo: { hz: 0.13, depth: 0.6 } },
    ],
  },
  // Cicadas buzzing in slow waves over soft surf.
  summer: {
    layers: [
      { wave: 'white', drone: true, gain: 0.16, filter: { type: 'bandpass', hz: 5200, to: 5800 }, tremolo: { hz: 0.12, depth: 0.85 } },
      { wave: 'triangle', notes: [4400], drone: true, gain: 0.015, tremolo: { hz: 24, depth: 0.8 } },
      { wave: 'brown', drone: true, gain: 0.4, filter: { type: 'lowpass', hz: 500 }, tremolo: { hz: 0.1, depth: 0.6 } },
    ],
  },
  // A light breeze with scattered chirps.
  spring: {
    layers: [
      { wave: 'pink', drone: true, gain: 0.22, filter: { type: 'lowpass', hz: 900 }, tremolo: { hz: 0.07, depth: 0.4 } },
      { wave: 'sine', notes: ['C7', 'D7', 'E7', 'G6'], step: 0.07, scatter: 0.12, gain: 0.05, attack: 0.01, release: 0.12, glide: 3 },
    ],
    reverb: 0.25,
  },
  // Wind with the odd rustle of leaves.
  fall: {
    layers: [
      { wave: 'pink', drone: true, gain: 0.38, filter: { type: 'bandpass', hz: 500, to: 1100 }, tremolo: { hz: 0.09, depth: 0.5 } },
      { wave: 'pink', scatter: 0.15, gain: 0.14, attack: 0.6, release: 1.2, filter: { type: 'bandpass', hz: 2400 } },
    ],
  },
  // Quiet woods, soft crickets, a far-off bird.
  forest: {
    layers: [
      { wave: 'brown', drone: true, gain: 0.25, filter: { type: 'lowpass', hz: 420 } },
      { wave: 'sine', notes: [4200, 4400], step: 0.06, scatter: 0.45, gain: 0.035, attack: 0.008, release: 0.06 },
      { wave: 'sine', notes: ['A6', 'F6'], step: 0.12, scatter: 0.05, gain: 0.05, attack: 0.01, release: 0.15, glide: -2 },
    ],
    reverb: 0.3,
  },
  // A deep underwater hum with slow bubbles.
  aquarium: {
    layers: [
      { wave: 'brown', drone: true, gain: 0.45, filter: { type: 'lowpass', hz: 260 }, tremolo: { hz: 0.05, depth: 0.3 } },
      { wave: 'sine', notes: ['C5', 'E5', 'G5', 'C6'], scatter: 0.3, gain: 0.06, attack: 0.012, release: 0.14, glide: 7 },
    ],
    reverb: 0.35,
  },
  // A still night with crickets.
  stars: {
    layers: [
      { wave: 'brown', drone: true, gain: 0.18, filter: { type: 'lowpass', hz: 300 } },
      { wave: 'sine', notes: [4300, 4500], step: 0.05, scatter: 0.7, gain: 0.04, attack: 0.008, release: 0.05 },
    ],
    reverb: 0.2,
  },
}

// The sounds a picture of your own can have, picked by Claude after a look at
// it. Each is a layer or two in the same style as the scenes above.
export const MIXES: Record<string, Layers> = {
  rain: AMBIENCE.rain!.layers,
  wind: AMBIENCE.winter!.layers,
  breeze: [AMBIENCE.spring!.layers[0]!],
  birds: [AMBIENCE.spring!.layers[1]!, AMBIENCE.forest!.layers[2]!],
  crickets: [AMBIENCE.stars!.layers[1]!],
  cicadas: AMBIENCE.summer!.layers.slice(0, 2),
  // Surf rolling in and out.
  waves: [
    { wave: 'brown', drone: true, gain: 0.5, filter: { type: 'lowpass', hz: 600 }, tremolo: { hz: 0.08, depth: 0.7 } },
    { wave: 'pink', drone: true, gain: 0.2, filter: { type: 'bandpass', hz: 900, to: 1600 }, tremolo: { hz: 0.08, depth: 0.6 } },
  ],
  // A brook: a bright, busy trickle.
  stream: [
    { wave: 'pink', drone: true, gain: 0.3, filter: { type: 'bandpass', hz: 1800, to: 3000 }, tremolo: { hz: 0.5, depth: 0.25 } },
    { wave: 'white', drone: true, gain: 0.04, filter: { type: 'highpass', hz: 5000 }, tremolo: { hz: 0.7, depth: 0.3 } },
  ],
  // A low roar with crackles.
  fire: [
    { wave: 'brown', drone: true, gain: 0.35, filter: { type: 'lowpass', hz: 350 }, tremolo: { hz: 0.3, depth: 0.35 } },
    { wave: 'white', scatter: 0.5, gain: 0.12, attack: 0.002, release: 0.04, filter: { type: 'bandpass', hz: 2600 } },
  ],
  bubbles: [AMBIENCE.aquarium!.layers[1]!],
  // Far-off traffic and a soft hum.
  city: [
    { wave: 'brown', drone: true, gain: 0.4, filter: { type: 'lowpass', hz: 200 } },
    { wave: 'pink', drone: true, gain: 0.12, filter: { type: 'bandpass', hz: 500, to: 800 }, tremolo: { hz: 0.05, depth: 0.3 } },
  ],
  // Soft, slow wind chimes.
  chimes: [{ wave: 'sine', notes: ['C6', 'D6', 'E6', 'G6', 'A6'], step: 0.4, scatter: 0.06, gain: 0.05, attack: 0.005, release: 1.6 }],
  night: [AMBIENCE.stars!.layers[0]!],
}

export const VOLUMES = { quiet: 0.55, medium: 0.8, loud: 1 } as const
export type Volume = keyof typeof VOLUMES

// The scene's sound, unless live weather says it is raining or snowing there.
export function ambienceFor(scene: string, fall: string | undefined, volume: Volume): ThemeAmbience | undefined {
  const key = fall !== undefined && ['drizzle', 'rain', 'downpour'].includes(fall) ? 'rain' : fall !== undefined && fall !== 'none' ? 'winter' : scene

  return leveled(AMBIENCE[key], volume)
}

// A picture's sounds together, at most 8 layers, with a little room around them.
export function mixFor(names: readonly string[], volume: Volume): ThemeAmbience | undefined {
  const layers = names.flatMap(name => MIXES[name] ?? []).slice(0, 8)

  return layers.length === 0 ? undefined : leveled({ layers, reverb: 0.2 }, volume)
}

function leveled(sound: { layers: Layers; reverb?: number } | undefined, volume: Volume): ThemeAmbience | undefined {
  if (sound === undefined) {
    return undefined
  }
  // The loudest layer of every scene reaches the level; the rest keep their mix.
  const loudest = Math.max(...sound.layers.map(layer => layer.gain ?? 0.5))
  const scale = VOLUMES[volume] / loudest

  return {
    layers: sound.layers.map(layer => ({ ...layer, gain: Math.min(1, Math.round((layer.gain ?? 0.5) * scale * 1000) / 1000) })) as Layers,
    ...(sound.reverb === undefined ? {} : { reverb: sound.reverb }),
  }
}
