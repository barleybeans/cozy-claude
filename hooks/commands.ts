// The Commands tab: slash commands you pinned, then the ones you used last.
// Kept in a file, so every chat shares them.

export type Saved = { pinned: string[]; recent: string[] }

// How many recent commands the tab lists under the pinned ones.
export const MOST_RECENT = 8
// How many the file remembers, so unpinning one can bring it back to the list.
const MOST_KEPT = 30

// A command's name as the app spells it: letters, digits and a few marks.
const isName = (one: unknown): one is string => typeof one === 'string' && /^[\w:.-]{1,64}$/.test(one)

// The first time, this mod's own command is pinned at the top.
export const firstSaved = (own: string): Saved => ({ pinned: [own], recent: [] })

export const savedFrom = (held: unknown, own: string): Saved => {
  const fields = held as { pinned?: unknown; recent?: unknown } | null
  if (typeof fields !== 'object' || fields === null || !Array.isArray(fields.pinned) || !Array.isArray(fields.recent)) {
    return firstSaved(own)
  }
  const once = (list: unknown[]) => [...new Set(list.filter(isName))]

  return { pinned: once(fields.pinned).slice(0, MOST_KEPT), recent: once(fields.recent).slice(0, MOST_KEPT) }
}

// A command just ran: it goes to the front of the recent list.
export const used = (saved: Saved, name: string): Saved =>
  isName(name) ? { ...saved, recent: [name, ...saved.recent.filter(one => one !== name)].slice(0, MOST_KEPT) } : saved

export const pin = (saved: Saved, name: string): Saved =>
  saved.pinned.includes(name) ? saved : { ...saved, pinned: [...saved.pinned, name].slice(0, MOST_KEPT) }

export const unpin = (saved: Saved, name: string): Saved => ({
  pinned: saved.pinned.filter(one => one !== name),
  // Back to the top of the recent ones, so it doesn't just vanish.
  recent: [name, ...saved.recent.filter(one => one !== name)].slice(0, MOST_KEPT),
})

// The recent commands to list: the newest first, none that is pinned.
export const recentOf = (saved: Saved) => saved.recent.filter(one => !saved.pinned.includes(one)).slice(0, MOST_RECENT)
