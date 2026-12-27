// Today's three: one tiny first step each day for up to three things a person
// wants to make progress on (they name them, with Claude's help: the
// set_up_today tool), a morning anchor, a wake-up time to aim for, a reward,
// kind streaks, free time between calendar events, and gentle nudges. Kept in
// ~/.claude/cozy-claude-today.json. Days are 'YYYY-MM-DD' in the Mac's own
// time zone (dates.ts).

import type { DayPlan, Nag, Plan, Slot, SlotSetup, Step } from '../types'
import type { CalendarEvent } from './calendar.ts'
import { clockOf } from './calendar.ts'
import { dayOf } from './dates.ts'

// The three places, in order. What each is called is the person's own (slots).
export const SLOT_IDS: Slot[] = ['one', 'two', 'three']
export const NAGS: [Nag, string][] = [['off', 'Off'], ['gentle', 'Gentle'], ['nagbot', 'Nagbot']]
// Nobody's plan until they set it up: no slots, anchor or reward.
export const FIRST_PLAN: Plan = { nag: 'gentle', anchor: '', days: {} }
// The desktop app draws every typing box about 22 letters wide.
export const HINT_FITS = 22
const FIRST_HINT = 'A tiny first step'
// Evening starts here: time to pick tomorrow's three. Nagbot checks in here.
export const EVENING_HOUR = 19
// Nagbot checks in at each of these hours until a step is done.
export const NAG_HOURS = [11, 14, 17]
// Free time is looked for until this hour.
const DAY_ENDS = 22
const KEEP_DAYS = 90

const plus = (day: string, days: number) => {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number)

  return dayOf(new Date(y, m - 1, d + days))
}
export const tomorrowOf = (day: string) => plus(day, 1)

const isStep = (one: any): one is Step => typeof one?.text === 'string' && typeof one.isDone === 'boolean'
const isDayKey = (key: string) => /^\d{4}-\d{2}-\d{2}$/.test(key)

// Whatever the file holds, as a plan: unknown or broken parts are dropped.
// Throws only when the file isn't a plan at all, so a change never overwrites it.
export function planFrom(raw: unknown): Plan {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error("it isn't a day plan")
  }
  const held = raw as Record<string, any>
  const days: Record<string, DayPlan> = {}

  for (const [key, one] of Object.entries(held.days ?? {})) {
    if (!isDayKey(key) || one === null || typeof one !== 'object') {
      continue
    }
    const steps: DayPlan['steps'] = {}

    for (const slot of SLOT_IDS) {
      if (isStep((one as any).steps?.[slot])) {
        steps[slot] = { text: (one as any).steps[slot].text, isDone: (one as any).steps[slot].isDone }
      }
    }
    days[key] = { steps, ...((one as any).anchor === true ? { anchor: true } : {}) }
  }
  const dated = (key: string) => (typeof held[key] === 'string' && isDayKey(held[key]) ? { [key]: held[key] as string } : {})

  const slots = slotsFrom(held.slots)
  const reward = typeof held.reward === 'string' ? held.reward.trim().slice(0, 40) : ''

  return {
    nag: NAGS.some(([nag]) => nag === held.nag) ? held.nag : FIRST_PLAN.nag,
    anchor: typeof held.anchor === 'string' ? held.anchor.slice(0, 80) : FIRST_PLAN.anchor,
    ...(slots === undefined ? {} : { slots }),
    ...(reward === '' ? {} : { reward }),
    ...(typeof held.wake === 'number' && held.wake >= 0 && held.wake < 24 * 60 ? { wake: Math.round(held.wake) } : {}),
    days,
    ...dated('greeted'),
    ...dated('reminded'),
    ...(typeof held.nagged === 'string' && /^\d{4}-\d{2}-\d{2}(T\d{2})?$/.test(held.nagged) ? { nagged: held.nagged as string } : {}),
  }
}

// Up to three named slots; anything else is dropped. A hint too long for the
// typing box gives way to a plain one, so it is never cut off.
export function slotsFrom(raw: unknown): SlotSetup[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined
  }
  const slots = raw
    .filter((one): one is Record<string, unknown> => one !== null && typeof one === 'object' && typeof one.name === 'string' && one.name.trim() !== '')
    .slice(0, 3)
    .map(one => {
      const hint = typeof one.hint === 'string' ? one.hint.trim() : ''

      return {
        name: (one.name as string).trim().slice(0, 24),
        emoji: typeof one.emoji === 'string' ? [...one.emoji.trim()].slice(0, 4).join('') : '',
        hint: hint === '' || hint.length > HINT_FITS ? FIRST_HINT : hint,
      }
    })

  return slots.length === 0 ? undefined : slots
}

export const isSetUp = (plan: Plan) => (plan.slots?.length ?? 0) > 0
// Each set-up slot with its place: { slot: 'one', name: 'Guitar', ... }.
export const slotsOf = (plan: Plan) => (plan.slots ?? []).map((one, i) => ({ slot: SLOT_IDS[i] as Slot, ...one }))

// Old days fall off, so the file stays small. Streaks need far fewer.
export function trimmed(plan: Plan, today: string): Plan {
  const oldest = plus(today, -KEEP_DAYS)

  return { ...plan, days: Object.fromEntries(Object.entries(plan.days).filter(([key]) => key >= oldest)) }
}

export const dayPlanOf = (plan: Plan, day: string): DayPlan => plan.days[day] ?? { steps: {} }

// Sets one slot's step. Empty text clears it.
export function withStep(plan: Plan, day: string, slot: Slot, text: string): Plan {
  const now = dayPlanOf(plan, day)
  const steps = { ...now.steps }
  const words = text.trim().slice(0, 80)

  if (words === '') {
    delete steps[slot]
  } else {
    steps[slot] = { text: words, isDone: false }
  }

  return { ...plan, days: { ...plan.days, [day]: { ...now, steps } } }
}

export function withDone(plan: Plan, day: string, slot: Slot, isDone: boolean): Plan {
  const now = dayPlanOf(plan, day)
  const step = now.steps[slot]

  return step === undefined ? plan : { ...plan, days: { ...plan.days, [day]: { ...now, steps: { ...now.steps, [slot]: { ...step, isDone } } } } }
}

export function withAnchor(plan: Plan, day: string, isDone: boolean): Plan {
  const { anchor: _, ...now } = dayPlanOf(plan, day)

  return { ...plan, days: { ...plan.days, [day]: isDone ? { ...now, anchor: true } : now } }
}

// The first step not yet done, in Build, Make, Practice order.
export function firstStep(plan: Plan, day: string): { slot: Slot; text: string } | undefined {
  const { steps } = dayPlanOf(plan, day)

  for (const { slot } of slotsOf(plan)) {
    const step = steps[slot]

    if (step !== undefined && !step.isDone) {
      return { slot, text: step.text }
    }
  }

  return undefined
}

export const hasSteps = (plan: Plan, day: string) => Object.keys(dayPlanOf(plan, day).steps).length > 0
export const anyDone = (plan: Plan, day: string) => Object.values(dayPlanOf(plan, day).steps).some(step => step?.isDone)
// Someone who has never picked a step hasn't asked for nudges yet.
export const hasStarted = (plan: Plan) => isSetUp(plan) && Object.values(plan.days).some(one => Object.keys(one.steps).length > 0)

// Days in a row a slot was done, counting today only once it's done, so an
// unfinished morning never reads as a broken streak.
export function streakOf(plan: Plan, slot: Slot, today: string): number {
  let day = plan.days[today]?.steps[slot]?.isDone === true ? today : plus(today, -1)
  let count = 0

  while (plan.days[day]?.steps[slot]?.isDone === true) {
    count++
    day = plus(day, -1)
  }

  return count
}

// Kind words only: a streak that ended just isn't shown.
export function streakLabel(count: number): string | undefined {
  if (count >= 7) {
    return `${count} days in a row 🔥`
  }
  if (count >= 2) {
    return `${count} days in a row`
  }

  return undefined
}

// "8", "8:30", "7am", "7:15 pm", "19:00": minutes after midnight.
export function wakeFrom(typed: string): number | undefined {
  const found = typed.trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?$/)

  if (found === null) {
    return undefined
  }
  let hour = Number(found[1])
  const minute = Number(found[2] ?? 0)
  const half = found[3]?.[0]

  if (minute > 59 || hour > 23 || (half !== undefined && (hour < 1 || hour > 12))) {
    return undefined
  }
  if (half === 'p' && hour < 12) {
    hour += 12
  }
  if (half === 'a' && hour === 12) {
    hour = 0
  }

  return hour * 60 + minute
}

export const wakeLabel = (minutes: number) => {
  const at = new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60)

  return clockOf(at.getTime())
}

// Gaps of half an hour or more between today's timed events, from now (or
// the wake-up time, or 8 AM) until 10 PM. At most three.
export function freeTimes(events: CalendarEvent[], now: number, wake = 8 * 60): { start: number; end: number; label: string }[] {
  const midnight = new Date(now)
  midnight.setHours(0, 0, 0, 0)
  const step = 5 * 60000
  let from = Math.max(Math.ceil(now / step) * step, midnight.getTime() + wake * 60000)
  const until = midnight.getTime() + DAY_ENDS * 3600000
  const busy = events.filter(one => !one.allDay && one.end > from && one.start < until).sort((a, b) => a.start - b.start)
  const free: { start: number; end: number; label: string }[] = []
  const add = (start: number, end: number) => {
    if (end - start >= 30 * 60000 && free.length < 3) {
      free.push({ start, end, label: `${clockOf(start)}–${clockOf(end)}` })
    }
  }

  for (const one of busy) {
    add(from, Math.min(one.start, until))
    from = Math.max(from, one.end)
  }
  add(from, until)

  return free
}

// marks: what to write to the plan once it's said, so no chat says it again.
export type Nudge = { kind: 'morning' | 'checkin' | 'evening'; text: string; marks: Partial<Pick<Plan, 'greeted' | 'nagged' | 'reminded'>> }

// Nagbot's check-ins, a little firmer each time, never unkind.
const checkinText = (index: number, step: string, reward?: string) =>
  [
    `Nagbot here 👋 Time for ${step}. Ten minutes${reward === undefined ? ", and you're on your way" : `, then ${reward}`}.`,
    `Nagbot again: ${step} is still waiting. Start a timer: the first minute is the hardest.`,
    `Last call from Nagbot today: ${step}. Even 5 minutes counts.`,
  ][Math.min(index, 2)] ?? ''

// What to say now, if anything, and only for someone who has used Today's
// three before: the morning hello once a day, Nagbot's check-ins at 11 AM,
// 2 PM and 5 PM until a step is done, and the evening reminder once a day.
export function nudgeFor(plan: Plan, now: Date): Nudge | undefined {
  const today = dayOf(now)
  const hour = now.getHours()

  if (plan.nag === 'off' || !hasStarted(plan)) {
    return undefined
  }
  const first = firstStep(plan, today)
  // The latest check-in hour that has come, as written to the plan.
  const due = [...NAG_HOURS].reverse().findIndex(at => at <= hour)
  const index = due === -1 ? -1 : NAG_HOURS.length - 1 - due
  const mark = index === -1 ? undefined : `${today}T${String(NAG_HOURS[index]).padStart(2, '0')}`
  const isChecking = plan.nag === 'nagbot' && mark !== undefined && first !== undefined && !anyDone(plan, today)

  if (plan.greeted !== today) {
    // A late hello stands in for the check-in that's due, so they don't come a minute apart.
    const marks = { greeted: today, ...(isChecking ? { nagged: mark } : {}) }

    if (!hasSteps(plan, today)) {
      return { kind: 'morning', text: "Good morning! Pick today's three tiny steps in the Today tab.", marks }
    }

    return first === undefined
      ? { kind: 'morning', text: "Today's three are all done. Enjoy the rest of your day!", marks }
      : { kind: 'morning', text: `Good morning! Start with: ${first.text}.${plan.reward === undefined ? '' : ` Then ${plan.reward} is yours.`}`, marks }
  }
  if (isChecking && (plan.nagged ?? '') < mark) {
    return { kind: 'checkin', text: checkinText(index, first.text, plan.reward), marks: { nagged: mark } }
  }
  if (hour >= EVENING_HOUR && plan.reminded !== today && !hasSteps(plan, tomorrowOf(today))) {
    return { kind: 'evening', text: "Before bed: pick tomorrow's three in the Today tab, so the morning starts easy.", marks: { reminded: today } }
  }

  return undefined
}

export const withNudged = (plan: Plan, nudge: Nudge): Plan => ({ ...plan, ...nudge.marks })

// What Claude may set with the set_up_today tool. Every field is optional:
// what's left out stays as it was.
export type SetupInput = {
  slots?: unknown
  anchor?: unknown
  wake?: unknown
  reward?: unknown
  reminders?: unknown
  today?: unknown
  tomorrow?: unknown
}

const stepsFrom = (raw: unknown) => (Array.isArray(raw) ? raw.slice(0, 3).map(one => (typeof one === 'string' ? one : '')) : undefined)

// Applies what Claude set. Problems are said back to Claude, never thrown.
export function withSetup(plan: Plan, input: SetupInput, today: string): { plan: Plan; problems: string[] } {
  const problems: string[] = []
  let next = plan

  if (input.slots !== undefined) {
    const slots = slotsFrom(input.slots)

    if (slots === undefined) {
      problems.push('slots: give 1 to 3 items, each with a name.')
    } else {
      next = { ...next, slots }
      const cut = (input.slots as any[]).filter(one => typeof one?.hint === 'string' && one.hint.trim().length > HINT_FITS)

      if (cut.length > 0) {
        problems.push(`A hint over ${HINT_FITS} characters was replaced with "${FIRST_HINT}". Keep hints short, like "10 min guitar".`)
      }
    }
  }
  if (typeof input.anchor === 'string') {
    next = { ...next, anchor: input.anchor.trim().slice(0, 80) }
  }
  if (typeof input.reward === 'string') {
    const { reward: _, ...rest } = next
    const words = input.reward.trim().slice(0, 40)
    next = words === '' ? rest : { ...rest, reward: words }
  }
  if (typeof input.wake === 'string') {
    const typed = input.wake.trim().toLowerCase()
    const wake = wakeFrom(typed)
    const { wake: _, ...rest } = next

    if (typed === '' || typed === 'none') {
      next = rest
    } else if (wake === undefined) {
      problems.push(`wake: "${input.wake}" isn't a time. Use something like "7:30am".`)
    } else {
      next = { ...rest, wake }
    }
  }
  if (input.reminders !== undefined) {
    if (NAGS.some(([nag]) => nag === input.reminders)) {
      next = { ...next, nag: input.reminders as Nag }
    } else {
      problems.push('reminders: use "off", "gentle" or "nagbot".')
    }
  }
  for (const [field, day] of [['today', today], ['tomorrow', tomorrowOf(today)]] as const) {
    const steps = stepsFrom(input[field])

    if (steps === undefined) {
      continue
    }
    if (!isSetUp(next)) {
      problems.push(`${field}: set up the slots first.`)
      continue
    }
    steps.forEach((text, i) => {
      const slot = SLOT_IDS[i]

      if (slot !== undefined && i < slotsOf(next).length && text.trim() !== '') {
        next = withStep(next, day, slot, text)
      }
    })
  }

  return { plan: next, problems }
}

// The setup in words, for Claude to read back before changing it.
export function summaryOf(plan: Plan, today: string): string {
  if (!isSetUp(plan)) {
    return "Today's three isn't set up yet."
  }
  const stepsOn = (day: string) =>
    slotsOf(plan)
      .map(({ slot, name }) => {
        const step = dayPlanOf(plan, day).steps[slot]

        return `${name}: ${step === undefined ? '(not picked)' : `${step.text}${step.isDone ? ' (done)' : ''}`}`
      })
      .join('; ')
  const streaks = slotsOf(plan)
    .map(({ slot, name }) => [name, streakOf(plan, slot, today)] as const)
    .filter(([, count]) => count > 0)
    .map(([name, count]) => `${name} ${count} day${count === 1 ? '' : 's'}`)

  return [
    `Slots: ${slotsOf(plan).map(one => `${one.emoji} ${one.name} (hint "${one.hint}")`.trim()).join(', ')}.`,
    `Morning anchor: ${plan.anchor === '' ? 'none' : plan.anchor}. Wake-up time: ${plan.wake === undefined ? 'none' : wakeLabel(plan.wake)}.`,
    `Reward: ${plan.reward ?? 'none'}. Reminders: ${plan.nag}.`,
    `Today: ${stepsOn(today)}.`,
    `Tomorrow: ${stepsOn(tomorrowOf(today))}.`,
    `Streaks: ${streaks.length === 0 ? 'none yet' : streaks.join(', ')}.`,
  ].join('\n')
}
