import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, ThemeColors, ThemeSetArgs, ThemeStyle } from 'claude-code'

import type { Look, Mod, Note, Plan, Sky, Slot, Tab, Theme, Tint, Todo } from '../types'
import { buddy, BUDDY_SIZE, peek, PEEK_SIZE } from './buddy.ts'
import { dayOf, dueLabel, dueOf } from './dates.ts'
import { anyDone, dayPlanOf, FIRST_PLAN, firstStep, freeTimes, isSetUp, NAGS, nudgeFor, planFrom, slotsOf, streakLabel, summaryOf, withSetup, streakOf, tomorrowOf, trimmed, wakeFrom, wakeLabel, withAnchor, withDone, withNudged, withStep } from './plan.ts'
import { ARCHIVE_WORD, askClaude, isArchiveAsk, tryArchive } from './archive.ts'
import { ambienceFor, MIXES, mixFor, VOLUMES } from './sounds.ts'
import { firstSaved, pin, recentOf, savedFrom, unpin, used } from './commands.ts'
import { CALENDAR_SCRIPT, clockOf, dayFrom, daysOf, eventsFromIcs, linkLabel, linkOf, nextUp, untilLabel } from './calendar.ts'
import type { CalendarEvent, Day, MacCalendar } from './calendar.ts'
import type { Saved } from './commands.ts'
import { ASK, drawPicture, fromBase64, isPictureAsk, namedPicture, zoomed, MOST_WIDE, pictureFrom, readBmp, seenFrom, SHAPE } from './picture.ts'
import type { Picture, Seen } from './picture.ts'
import type { Volume } from './sounds.ts'
import { makeColors } from './make-colors.js'
import { SCENES } from './scenes.ts'
import { STRIPS } from './strips.ts'
import { LAYERS } from './layers.ts'

// What the tab draws. The file is the real list, shared by every session.
const todos = atom({ plugin: 'cozy-claude', key: 'todos' } as const, [], { shape: 'todos-1' })
// Counts tasks added here: a new key gives the text field a fresh, empty start.
const added = atom({ plugin: 'cozy-claude', key: 'added' } as const, 0)

async function fileOf($: EngineInterface) {
  return `${await homeOf($)}/.claude/cozy-claude-todos.json`
}

const isTodo = (one: any): one is Todo =>
  typeof one?.id === 'number' && typeof one.text === 'string' && typeof one.isDone === 'boolean' &&
  (one.due === undefined || typeof one.due === 'string')

// Throws on a damaged file, so that a change never overwrites it.
async function load($: EngineInterface, file: string): Promise<Todo[]> {
  if (!(await $.fs.exists(file))) {
    return []
  }
  const list: unknown = JSON.parse(await $.fs.read(file))

  if (!Array.isArray(list) || !list.every(isTodo)) {
    throw new Error('it is not a list of tasks')
  }

  return list
}

async function showTodos($: EngineInterface, list: Todo[]) {
  if (JSON.stringify(await read($, todos)) !== JSON.stringify(list)) {
    await update($, todos, () => list)
  }
}

async function refreshTodos($: EngineInterface) {
  try {
    await showTodos($, await load($, await fileOf($)))
  } catch {
    // Half written by another session, or damaged: keep what is on screen.
  }
}

// Writes only over the version it read, so two sessions never lose a task.
async function changeTodos($: EngineInterface, fn: (list: Todo[]) => Todo[]): Promise<boolean> {
  try {
    const file = await fileOf($)

    for (let tries = 0; tries < 5; tries++) {
      const version = (await $.fs.exists(file)) ? ((await $.fs.stat(file)).version ?? 0) : 0
      const list = fn(await load($, file))
      const { isSet } = await $.fs.write(file, JSON.stringify(list, null, 2) + '\n', { ifVersion: version })

      if (isSet) {
        await showTodos($, list)

        return true
      }
    }
    $.ui.toast('To-do list is busy. Try again.')
  } catch (error) {
    $.ui.toast(`To-do list not saved: ${error instanceof Error ? error.message : String(error)}`)
  }

  return false
}

// "essay friday" becomes the task "essay", due this Friday.
async function addTodo($: EngineInterface, typed: string) {
  const { text, due } = dueOf(typed, new Date(await $.clock.now()))

  return changeTodos($, list => [
    ...list,
    { id: list.reduce((top, one) => Math.max(top, one.id), 0) + 1, text, isDone: false, ...(due === undefined ? {} : { due }) },
  ])
}

// Dated tasks first, soonest first; then the rest as added; done ones last.
export const inOrder = (list: Todo[]) => {
  const open = list.filter(one => !one.isDone)
  const dated = open.filter(one => one.due !== undefined).sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''))

  return [...dated, ...open.filter(one => one.due === undefined), ...list.filter(one => one.isDone)]
}

// Today's three (plan.ts): its own file, shared by every chat like the to-dos.
const plan = atom({ plugin: 'cozy-claude', key: 'plan' } as const, FIRST_PLAN, { shape: 'plan-1' })
// A new key gives the step fields a fresh, empty start after each save.
const planField = atom({ plugin: 'cozy-claude', key: 'planField' } as const, 0)
const planDay = atom({ plugin: 'cozy-claude', key: 'planDay' } as const, 'today')
const planSettings = atom({ plugin: 'cozy-claude', key: 'planSettings' } as const, false)

async function planFile($: EngineInterface) {
  return `${await homeOf($)}/.claude/cozy-claude-today.json`
}

// Throws on a damaged file, so that a change never overwrites it.
async function loadPlan($: EngineInterface, file: string): Promise<Plan> {
  return (await loadPlanWithExtras($, file)).plan
}

// What this version knows of the file. Anything else in it (a field a newer
// version added) is kept as it was on every save, so an older copy of the mod
// still open in another chat never wipes it.
const PLAN_KEYS = ['nag', 'anchor', 'wake', 'slots', 'reward', 'days', 'greeted', 'nagged', 'reminded']

async function loadPlanWithExtras($: EngineInterface, file: string): Promise<{ plan: Plan; extras: Record<string, unknown> }> {
  if (!(await $.fs.exists(file))) {
    return { plan: FIRST_PLAN, extras: {} }
  }
  const raw: unknown = JSON.parse(await $.fs.read(file))
  const plan = planFrom(raw)
  const extras = Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter(([key]) => !PLAN_KEYS.includes(key)))

  return { plan, extras }
}

async function showPlan($: EngineInterface, held: Plan) {
  if (JSON.stringify(await read($, plan)) !== JSON.stringify(held)) {
    await update($, plan, () => held)
  }
}

async function refreshPlan($: EngineInterface) {
  try {
    await showPlan($, await loadPlan($, await planFile($)))
  } catch {
    // Half written by another chat, or damaged: keep what is on screen.
  }
}

// Writes only over the version it read, like the to-dos. fn may answer
// undefined to change nothing (another chat already did it).
async function changePlan($: EngineInterface, fn: (held: Plan, today: string) => Plan | undefined): Promise<boolean> {
  try {
    const file = await planFile($)
    const today = dayOf(new Date(await $.clock.now()))

    for (let tries = 0; tries < 5; tries++) {
      const version = (await $.fs.exists(file)) ? ((await $.fs.stat(file)).version ?? 0) : 0
      const { plan: held, extras } = await loadPlanWithExtras($, file)
      const changed = fn(held, today)

      if (changed === undefined) {
        await showPlan($, held)

        return false
      }
      const kept = trimmed(changed, today)
      const { isSet } = await $.fs.write(file, JSON.stringify({ ...extras, ...kept }, null, 2) + '\n', { ifVersion: version })

      if (isSet) {
        await showPlan($, kept)

        return true
      }
    }
    $.ui.toast("Today's three is busy. Try again.")
  } catch (error) {
    $.ui.toast(`Today's three not saved: ${error instanceof Error ? error.message : String(error)}`)
  }

  return false
}

// Once a minute: the morning hello (the first time Claude opens each day),
// Nagbot's check-ins (11 AM, 2 PM, 5 PM until a step is done), and the evening
// "pick tomorrow's three". Each is said once, in one chat only: the first to
// write it to the file.
async function checkNudge($: EngineInterface) {
  const now = new Date(await $.clock.now())
  let said: ReturnType<typeof nudgeFor>
  const isClaimed = await changePlan($, (held, today) => {
    said = nudgeFor(held, now)

    return said === undefined ? undefined : withNudged(held, said)
  })

  if (!isClaimed || said === undefined) {
    return
  }
  const shown = await read($, look)

  if (shown.today && !shown.hidden) {
    await update($, planDay, () => (said?.kind === 'evening' ? 'tomorrow' : 'today'))
    await show($, 'today')
  }
  $.ui.toast(said.text)
}

// Set up with Claude: a starter message in the chat box. Claude asks a few
// questions and sets everything with the set_up_today tool (registered at
// session.start), whose description tells it how.
export const SETUP_PROMPT =
  "Help me set up Today's three in Cozy Claude. Ask me a few quick questions, one at a time, then set it up for me and explain how it all works."

async function askSetup($: EngineInterface) {
  await $.prompt.fill({ text: SETUP_PROMPT, mode: 'replace' })
  await close($)
}

// What the set_up_today tool tells Claude: how to set Today's three up with
// someone, and what to explain once it's done.
const SETUP_TOOL_ABOUT = [
  "Sets up and changes Today's three in the Cozy Claude bar above the message box: each day, one tiny first step for each of up to three things the person wants to make progress on, plus a morning habit, a wake-up time, a reward and reminders. Call it with no fields to read the current setup, the calendar status and what to explain.",
  'To set it up with someone, ask one short question at a time, in plain, friendly words:',
  '1. What 1 to 3 things they want to make a little progress on each day (a project, a skill, a hobby, schoolwork, health). Each becomes a slot: a short name, an emoji, and a hint of at most 20 characters showing a tiny first step, like "10 min guitar".',
  '2. A small morning habit to start the day, like "10 min outside before screens", and a wake-up time to aim for. Both optional.',
  '3. A reward they get after the first step, like "games" or "an episode of my show". Optional, never framed as a punishment.',
  '4. How much reminding they want: "off", "gentle" (a hello the first time Claude opens each day, and a reminder in the evening to pick tomorrow\'s three) or "nagbot" (gentle, plus check-ins at 11 AM, 2 PM and 5 PM, each a little firmer, until a step is done).',
  '5. Their first tiny steps for today (or tomorrow, if it is evening). Tiny means 5 to 15 minutes, easy to start. If they would rather you choose, pick one for each slot from their open to-dos, which the result lists (call with no fields first to see them), soonest due first, and say which you picked and why.',
  "Then call this tool once with everything. If the calendar status says the Mac calendar is denied or unavailable, offer to connect a calendar: the person pastes their calendar's private iCal link (Google: Settings, the calendar, \"Secret address in iCal format\"; Outlook: Settings, Calendar, Shared calendars, Publish, ICS link), and you pass it as calendar_link.",
  'Afterwards, explain how it works in a few short, plain lines, as the result describes. Keep it encouraging: streaks celebrate, a missed day just starts a fresh count.',
  "Morning email (optional): if you can create scheduled tasks and send email through a connected Gmail, offer a short email each morning, about 30 minutes after their wake-up time. Confirm the time and that it goes to their own address only, then create a daily task whose prompt is self-contained: call mcp__cozy-claude__set_up_today with no fields; if today's steps aren't picked, choose one per slot from the open to-dos and set them with `today`; then email the person, at their own address and no one else, a short, kind summary with the subject \"Your day, <weekday, month day>: first up, <first step>\" and, in plain lines: the morning habit, today's three with the first on top, today's events and free time, any streaks, the reward, and one encouraging line. Mention that scheduled tasks run only while the Claude app is open and the computer is awake.",
].join('\n')

// Quick notes and saved prompts: short lines in a file each, shared by every chat.
const notes = atom({ plugin: 'cozy-claude', key: 'notes' } as const, [], { shape: 'notes-1' })
const prompts = atom({ plugin: 'cozy-claude', key: 'prompts' } as const, [], { shape: 'prompts-1' })
const noteField = atom({ plugin: 'cozy-claude', key: 'noteField' } as const, 0)
type Lines = 'notes' | 'prompts'
const LINE_FILES: Record<Lines, string> = { notes: 'cozy-claude-notes.json', prompts: 'cozy-claude-prompts.json' }
const FIRST_PROMPTS = ['Quiz me on this', 'Explain it simpler', 'Check my work for mistakes', 'Sum this up in 3 bullet points']
const isNote = (one: any): one is Note => typeof one?.id === 'number' && typeof one.text === 'string'

async function linesFile($: EngineInterface, which: Lines) {
  return `${await homeOf($)}/.claude/${LINE_FILES[which]}`
}

async function loadLines($: EngineInterface, which: Lines, file: string): Promise<Note[]> {
  if (!(await $.fs.exists(file))) {
    return which === 'prompts' ? FIRST_PROMPTS.map((text, i) => ({ id: i + 1, text })) : []
  }
  const list: unknown = JSON.parse(await $.fs.read(file))

  if (!Array.isArray(list) || !list.every(isNote)) {
    throw new Error('it is not a list')
  }

  return list
}

async function showLines($: EngineInterface, which: Lines, list: Note[]) {
  if (which === 'notes') {
    if (JSON.stringify(await read($, notes)) !== JSON.stringify(list)) {
      await update($, notes, () => list)
    }
  } else if (JSON.stringify(await read($, prompts)) !== JSON.stringify(list)) {
    await update($, prompts, () => list)
  }
}

async function refreshLines($: EngineInterface, which: Lines) {
  try {
    await showLines($, which, await loadLines($, which, await linesFile($, which)))
  } catch {
    // Half written by another chat, or damaged: keep what is on screen.
  }
}

async function changeLines($: EngineInterface, which: Lines, fn: (list: Note[]) => Note[]) {
  try {
    const file = await linesFile($, which)

    for (let tries = 0; tries < 5; tries++) {
      const version = (await $.fs.exists(file)) ? ((await $.fs.stat(file)).version ?? 0) : 0
      const list = fn(await loadLines($, which, file))
      const { isSet } = await $.fs.write(file, JSON.stringify(list, null, 2) + '\n', { ifVersion: version })

      if (isSet) {
        await showLines($, which, list)

        return true
      }
    }
  } catch (error) {
    $.ui.toast(`Not saved: ${error instanceof Error ? error.message : String(error)}`)
  }

  return false
}

const addLine = ($: EngineInterface, which: Lines, text: string) =>
  changeLines($, which, list => [...list, { id: list.reduce((top, one) => Math.max(top, one.id), 0) + 1, text: text.slice(0, 2000) }])

// A saved prompt goes into the chat bar, after anything already typed there.
async function usePrompt($: EngineInterface, text: string) {
  const draft = (await $.prompt.read()).text
  await $.prompt.fill(draft.trim() === '' ? { text } : { text: `${draft.trimEnd()} ${text}`, mode: 'replace' })
  await close($)
}

// The Today tab: your calendar, read now and then (calendar.ts), kept in memory
// only. The beat redraws the "in 25 min" countdowns each minute.
const day = atom({ plugin: 'cozy-claude', key: 'day' } as const, { access: 'unknown', events: [], calendars: [] } as Day, { shape: 'day-2' })
const minuteBeat = atom({ plugin: 'cozy-claude', key: 'minuteBeat' } as const, 0)

// Calendar links people paste (Google, Outlook, iCloud): private addresses, so
// kept in their own file on this computer only. Each is read at most every 15
// minutes; its events are worked out for today and tomorrow (calendar.ts).
const calendarLinks = atom({ plugin: 'cozy-claude', key: 'calendarLinks' } as const, [] as string[], { shape: 'links-1' })
const calendarNote = atom({ plugin: 'cozy-claude', key: 'calendarNote' } as const, '')
const linkCache = new Map<string, { at: number; text: string }>()

// Mac calendars you turned off in Today, by the Mac's own id for each, kept in
// their own file on this computer. Off a Mac there are none to turn off, so the
// list never shows and this file is never written.
const hiddenCalendars = atom({ plugin: 'cozy-claude', key: 'hiddenCalendars' } as const, [] as string[], { shape: 'hidden-1' })
const calendarsOpen = atom({ plugin: 'cozy-claude', key: 'calendarsOpen' } as const, false)
// The Mac's last answer, so turning a calendar on or off redraws at once
// instead of asking the Mac again.
let lastMac: Day | undefined

async function hiddenFile($: EngineInterface) {
  return `${await homeOf($)}/.claude/cozy-claude-hidden-calendars.json`
}

async function loadHidden($: EngineInterface): Promise<string[]> {
  try {
    const file = await hiddenFile($)

    if (!(await $.fs.exists(file))) {
      return []
    }
    const held: unknown = JSON.parse(await $.fs.read(file))

    return Array.isArray(held) ? held.filter((one): one is string => typeof one === 'string' && one !== '').slice(0, 40) : []
  } catch {
    return []
  }
}

async function flipCalendar($: EngineInterface, id: string) {
  const held = await loadHidden($)
  const hidden = held.includes(id) ? held.filter(one => one !== id) : [...held, id]
  await $.fs.write(await hiddenFile($), JSON.stringify(hidden, null, 2) + '\n')
  await update($, hiddenCalendars, () => hidden)
  await refreshCalendar($, false)
}

async function linksFile($: EngineInterface) {
  return `${await homeOf($)}/.claude/cozy-claude-calendars.json`
}

async function loadLinks($: EngineInterface): Promise<string[]> {
  try {
    const file = await linksFile($)

    if (!(await $.fs.exists(file))) {
      return []
    }
    const held: unknown = JSON.parse(await $.fs.read(file))

    return Array.isArray(held) ? held.filter((one): one is string => typeof one === 'string' && linkOf(one) === one).slice(0, 10) : []
  } catch {
    return []
  }
}

async function changeLinks($: EngineInterface, fn: (links: string[]) => string[]) {
  const links = fn(await loadLinks($))
  await $.fs.write(await linksFile($), JSON.stringify(links, null, 2) + '\n')
  await update($, calendarLinks, () => links)
  await update($, calendarNote, () => '')
  await refreshCalendar($)
}

async function addLink($: EngineInterface, typed: string) {
  const link = linkOf(typed)

  if (link === undefined) {
    await update($, calendarNote, () => "That doesn't look like a calendar link. It should start with https:// or webcal://.")

    return false
  }
  await changeLinks($, links => [...links.filter(one => one !== link), link])

  return true
}

// fresh: ask the Mac again. Turning a calendar on or off reuses its last answer.
async function refreshCalendar($: EngineInterface, fresh = true) {
  if (!(await read($, look)).today) {
    return
  }
  const now = await $.clock.now()
  const midnight = new Date(now)
  midnight.setHours(0, 0, 0, 0)
  const [from, to] = [midnight.getTime(), midnight.getTime() + 48 * 3600000]
  let mac: Day

  if (!fresh && lastMac !== undefined) {
    mac = lastMac
  } else {
    try {
      // The first time, the Mac asks you to allow it: up to a minute for your answer.
      const done = await $.process.run(['/usr/bin/osascript', '-l', 'JavaScript', '-e', CALENDAR_SCRIPT], { timeoutMs: 70000 })
      mac = done.exitCode === 0 ? dayFrom(done.stdout) : { access: 'unknown', events: [] }
    } catch {
      // No osascript: not a Mac (Windows). Calendar links still work.
      mac = { access: 'none', events: [] }
    }
    lastMac = mac
  }
  const hidden = await loadHidden($)

  if (JSON.stringify(await read($, hiddenCalendars)) !== JSON.stringify(hidden)) {
    await update($, hiddenCalendars, () => hidden)
  }
  const macCalendars = mac.calendars ?? []
  const shownMac = mac.events.filter(one => one.calendarId === undefined || !hidden.includes(one.calendarId))
  const links = await loadLinks($)

  if (JSON.stringify(await read($, calendarLinks)) !== JSON.stringify(links)) {
    await update($, calendarLinks, () => links)
  }
  const fromLinks: CalendarEvent[] = []
  let failed = 0

  for (const link of links) {
    let held = linkCache.get(link)

    if (held === undefined || now - held.at > 15 * 60000) {
      try {
        const got = await $.http.fetch(link, { timeoutMs: 20000 })

        if (got.ok && got.text.includes('BEGIN:VCALENDAR')) {
          held = { at: now, text: got.text }
          linkCache.set(link, held)
        } else {
          failed++
        }
      } catch {
        failed++
      }
    }
    if (held !== undefined) {
      fromLinks.push(...eventsFromIcs(held.text, from, to, linkLabel(link).split(' ')[0] ?? 'Calendar'))
    }
  }
  // The same event on the Mac and in a link shows once.
  const seen = new Set<string>()
  const events = [...shownMac, ...fromLinks]
    .filter(one => {
      const key = `${one.title}@${one.start}`

      if (seen.has(key)) {
        return false
      }
      seen.add(key)

      return true
    })
    .sort((a, b) => a.start - b.start)
    .slice(0, 80)
  const read_: Day = { access: links.length > 0 && mac.access !== 'ok' ? 'ok' : mac.access, events, calendars: macCalendars }

  if (failed > 0) {
    await update($, calendarNote, () => `Couldn't read ${failed === 1 ? 'a calendar link' : `${failed} calendar links`} just now. Check that it is the private iCal address.`)
  } else if ((await read($, calendarNote)).startsWith("Couldn't read")) {
    await update($, calendarNote, () => '')
  }
  if (JSON.stringify(await read($, day)) !== JSON.stringify(read_)) {
    await update($, day, () => read_)
  }
}

// Ask Claude about a to-do: a plan in small steps, around what is left of today.
async function askAbout($: EngineInterface, task: Todo) {
  const now = await $.clock.now()
  const { today, tomorrow } = daysOf(await read($, day), now)
  const left = [...today.filter(one => !one.allDay && one.end > now), ...tomorrow.filter(one => !one.allDay)]
  const when = task.due === undefined ? '' : ` (due ${dueLabel(task.due, new Date(now)).label.toLowerCase()})`
  const schedule =
    left.length === 0
      ? ''
      : ` Here is my schedule, so you can fit the steps around it: ${left
          .slice(0, 8)
          .map(one => `${new Date(one.start).toDateString() === new Date(now).toDateString() ? 'today' : 'tomorrow'} ${clockOf(one.start)} to ${clockOf(one.end)} ${one.title}`)
          .join('; ')}.`
  await $.prompt.fill({ text: `Help me get this done: "${task.text}"${when}. Break it into small steps and say when to do each.${schedule}`, mode: 'replace' })
  await close($)
}

// The Commands tab: pinned and recent slash commands, in a file every chat shares,
// with the one line the app shows for each.
const OWN_COMMAND = 'cozy'
const commands = atom({ plugin: 'cozy-claude', key: 'commands' } as const, firstSaved(OWN_COMMAND), { shape: 'commands-1' })
const commandAbout = atom({ plugin: 'cozy-claude', key: 'commandAbout' } as const, [], { shape: 'commandAbout-2' })
// Which page of the Commands tab is showing: every command, or yours.
const commandPage = atom({ plugin: 'cozy-claude', key: 'commandPage' } as const, 'all')
// The command clicked on the All page, whose description shows above the list.
const commandPicked = atom({ plugin: 'cozy-claude', key: 'commandPicked' } as const, '')
// The groups on the All page, in the order the app's own list has them.
const SOURCES = [['builtin', "Claude's own"], ['plugin', 'From mods and skills'], ['user', 'Your own'], ['mcp', 'From connectors']] as const

async function commandsFile($: EngineInterface) {
  return `${await homeOf($)}/.claude/cozy-claude-commands.json`
}

async function loadCommands($: EngineInterface, file: string): Promise<Saved> {
  return (await $.fs.exists(file)) ? savedFrom(JSON.parse(await $.fs.read(file)), OWN_COMMAND) : firstSaved(OWN_COMMAND)
}

async function showCommands($: EngineInterface, saved: Saved) {
  if (JSON.stringify(await read($, commands)) !== JSON.stringify(saved)) {
    await update($, commands, () => saved)
  }
}

async function refreshCommands($: EngineInterface) {
  try {
    await showCommands($, await loadCommands($, await commandsFile($)))
  } catch {
    // Half written by another chat, or damaged: keep what is on screen.
  }
}

async function changeCommands($: EngineInterface, fn: (saved: Saved) => Saved) {
  try {
    const file = await commandsFile($)

    for (let tries = 0; tries < 5; tries++) {
      const version = (await $.fs.exists(file)) ? ((await $.fs.stat(file)).version ?? 0) : 0
      const saved = fn(await loadCommands($, file))
      const { isSet } = await $.fs.write(file, JSON.stringify(saved, null, 2) + '\n', { ifVersion: version })

      if (isSet) {
        await showCommands($, saved)

        return
      }
    }
  } catch {
    // Not saved this time: the next command tries again.
  }
}

// What each command does, as the app's own list of slash commands says.
async function learnCommands($: EngineInterface) {
  try {
    const listed = (await $.command.list()).map(one => ({ name: one.name, description: one.description, source: one.source }))

    if (JSON.stringify(await read($, commandAbout)) !== JSON.stringify(listed)) {
      await update($, commandAbout, () => listed)
    }
  } catch {
    // The list isn't there yet: the tab shows names alone.
  }
}

// A clicked command goes into the chat bar, ahead of anything already typed.
async function useCommand($: EngineInterface, name: string) {
  const draft = (await $.prompt.read()).text.trim()
  await $.prompt.fill({ text: draft === '' ? `/${name} ` : `/${name} ${draft}`, mode: 'replace' })
  await close($)
}

const mods = atom({ plugin: 'cozy-claude', key: 'mods' } as const, [], { shape: 'mods-1' })

// True from a switch until this chat reloads its mods.
const waiting = atom({ plugin: 'cozy-claude', key: 'waiting' } as const, false)

// One switch at a time, so that two quick clicks don't write settings together.
let isBusy = false

// Your home folder: HOME on a Mac, USERPROFILE on Windows, where HOME is often unset.
async function homeOf($: EngineInterface): Promise<string> {
  return (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? ''
}

// Runs this app's own `claude plugin ...`, found by this session's process.
async function claude($: EngineInterface, args: string[]): Promise<string> {
  const { CLAUDE_PID } = await $.process.hookEnv()
  // Windows has no ps: there the app's own claude on the PATH does it.
  const found = await $.process.run(['ps', '-p', String(CLAUDE_PID), '-o', 'comm=']).catch(() => ({ stdout: '' }))
  const ran = await $.process.run([found.stdout.trim() || 'claude', 'plugin', ...args])

  if (ran.exitCode !== 0) {
    throw new Error((ran.stderr || ran.stdout).trim().slice(0, 200) || 'the command failed')
  }

  return ran.stdout
}

// always-snow -> Always snow
const titled = (name: string) => {
  const words = name.replace(/[-_]+/g, ' ')

  return words.charAt(0).toUpperCase() + words.slice(1)
}

async function about($: EngineInterface, folder: unknown): Promise<string> {
  try {
    const { description } = JSON.parse(await $.fs.read(`${folder}/.claude-plugin/plugin.json`))

    return typeof description === 'string' ? description : ''
  } catch {
    return ''
  }
}

async function refreshMods($: EngineInterface) {
  const rows: any[] = JSON.parse(await claude($, ['list', '--json']))
  const list: Mod[] = []

  for (const row of rows) {
    const id = String(row.id)
    const name = id.split('@')[0] ?? id

    // Built-in parts of the app, and this bar itself, have no switch here.
    if (id.endsWith('@builtin') || name === 'cozy-claude' || list.some(one => one.id === id)) {
      continue
    }
    list.push({ id, name: titled(name), about: await about($, row.installPath), isOn: row.enabled === true })
  }
  list.sort((a, b) => a.name.localeCompare(b.name))
  await update($, mods, () => list)
}

const why = (error: unknown) => (error instanceof Error ? error.message : String(error))

// Listing runs a separate program, which can be slow: never make a click wait for it.
async function listMods($: EngineInterface) {
  try {
    await refreshMods($)
  } catch (error) {
    $.ui.toast(`Could not list your mods: ${why(error)}`)
  }
}

async function flipMod($: EngineInterface, id: string) {
  if (isBusy) {
    return
  }
  isBusy = true

  try {
    const isOn = (await read($, mods)).find(one => one.id === id)?.isOn === true
    // Shows the new position at once; the list read afterwards has the last word.
    await update($, mods, now => (now ?? []).map(one => (one.id === id ? { ...one, isOn: !isOn } : one)))
    await claude($, [isOn ? 'disable' : 'enable', id])
    await refreshMods($)
    await update($, waiting, () => true)
  } catch (error) {
    $.ui.toast(`Could not switch that mod: ${why(error)}`)
    await listMods($)
  } finally {
    isBusy = false
  }
}

// Only the person can run a reload, so this writes it for them to send.
async function offerReload($: EngineInterface) {
  const { isFilled } = await $.prompt.fill({ text: '/reload-plugins', mode: 'replace' })

  $.ui.toast(isFilled ? 'Press Enter to apply your changes.' : 'Type /reload-plugins and send it.')
}

// The New session page asks a mod for this one drawing and never for a Backdrop,
// so the background shows there as a strip. The app drops pictures past 64 KB.
const NEW_SESSION = 'above-prompt-draft'

// Which tab is open above the chat bar. Closed, the bar is one short row.
const tab = atom({ plugin: 'cozy-claude', key: 'tab' } as const, 'none')
// The width of the message box in cells, once the app offers the spot on its top
// edge: then the closed bar floats there as a strip, with no panel around it.
const floating = atom({ plugin: 'cozy-claude', key: 'floating' } as const, 0)
// Whether the strip has said it is on screen, standing on the message box. Until it
// says so, and again once it goes quiet, the bar keeps its own row: an offered spot
// alone is no proof the strip drew (its frame can fail to load, or find no box).
const stripShown = atom({ plugin: 'cozy-claude', key: 'stripShown' } as const, false)
let stripHeardAt = 0
// The strip says it is there about every 2 seconds; this long without a word is gone.
export const STRIP_QUIET_MS = 6000

async function hearStrip($: EngineInterface, isPlaced: boolean) {
  stripHeardAt = await $.clock.now()

  if ((await read($, stripShown)) !== isPlaced) {
    await update($, stripShown, () => isPlaced)
  }
}

async function checkStrip($: EngineInterface) {
  if (!(await read($, stripShown))) {
    return
  }
  const now = await $.clock.now()

  // With a tab open the strip steps aside on purpose: that is not going quiet.
  if ((await read($, tab)) !== 'none' || (await read($, look)).hidden) {
    stripHeardAt = now

    return
  }
  if (now - stripHeardAt > STRIP_QUIET_MS) {
    await update($, stripShown, () => false)
  }
}
const GAP_CELLS = 1.3
// The bar's solid fill, open or closed, and its words, which follow Claude's own light
// or dark mode (checkMode). The app draws no fill for its theme colors, so the bar has
// colors of its own. Dark mode: a solid dark bar with light words. Light mode: frosted
// white with dark words.
export const BAR_LOOKS = {
  dark: { fill: '#1f1f1f', ink: '#ececec', dim: '#9a9a9a' },
  light: { fill: '#ffffffbf', ink: '#1f1f1f', dim: '#6b6b6b' },
}
// A mod can't ask the app for its mode, so read what Claude saved: "userThemeMode" in
// its config.json is "light", "dark" or "system", and "system" asks the computer (Mac,
// then Windows). Every chat reads that same file, so they all agree.
const lightMode = atom({ plugin: 'cozy-claude', key: 'lightMode' } as const, false)
// How often each chat looks again, so a change of mode reaches it within seconds.
export const MODE_EVERY = 3000

// true for light, false for dark, undefined when it can't tell (keep what shows).
export async function isLight($: EngineInterface): Promise<boolean | undefined> {
  const home = await homeOf($)
  const appData = (await $.env.get('APPDATA')) ?? `${home}/AppData/Roaming`
  for (const file of [`${home}/Library/Application Support/Claude/config.json`, `${appData}/Claude/config.json`]) {
    let isThere = false
    try {
      isThere = await $.fs.exists(file)
    } catch {}
    if (!isThere) continue
    let mode: unknown
    try {
      mode = JSON.parse(await $.fs.read(file))?.userThemeMode
    } catch {
      // Caught mid-save, or not readable just now: never guess from the computer instead.
      return undefined
    }
    if (mode === 'light') return true
    if (mode === 'dark') return false
    break
  }
  try {
    // Exit 0 with "Dark" in dark mode; in light mode the Mac has no such setting.
    const mac = await $.process.run(['/usr/bin/defaults', 'read', '-g', 'AppleInterfaceStyle'], { timeoutMs: 5000 })
    if (/dark/i.test(mac.stdout)) return false
    if (/does not exist/i.test(mac.stderr) || (mac.exitCode !== 0 && mac.stdout.trim() === '')) return true
  } catch {}
  try {
    const win = await $.process.run(['reg', 'query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', '/v', 'AppsUseLightTheme'], { timeoutMs: 5000 })
    if (/AppsUseLightTheme/.test(win.stdout)) return /0x1\b/.test(win.stdout)
  } catch {}
  return undefined
}

// Looks at Claude's mode and, when it changed, saves it, which redraws the bar.
// Run from a timer, never while drawing (saving then is refused). A failed look or
// save changes nothing and is simply tried again at the next one.
async function checkMode($: EngineInterface, redraw = true) {
  try {
    const light = await isLight($)
    if (light === undefined || light === (await read($, lightMode))) return
    await update($, lightMode, () => light)
    // Your message bubbles follow the bar: light in light mode, dark in dark mode.
    if (redraw) await draw($, await read($, look))
  } catch (error) {
    $.ui.log(`cozy-claude: light mode check: ${why(error)}`, { to: 'debug' })
  }
}

// Whether the chat shows light now: retro and the starry night are always dark, a Light
// or Dark theme picks its own mode, and anything else follows Claude's setting.
export const isLightLook = (now: Look, claudeLight: boolean) =>
  now.retro || now.background === 'stars' ? false : now.theme === 'light' ? true : now.theme === 'dark' ? false : claudeLight

// The bar's colors in a mode: a color theme tints its fill, a little, with its color.
export const barLookFor = (theme: Theme, light: boolean) => {
  const base = light ? BAR_LOOKS.light : BAR_LOOKS.dark
  const line = LINES[theme]

  if (line === undefined) return base

  return { ...base, fill: light ? `${mix('#ffffff', line, 0.1)}bf` : mix(BAR_LOOKS.dark.fill, line, 0.14) }
}

// The bar's colors now. Only reads: checkMode keeps Claude's mode up to date.
async function barLook($: EngineInterface) {
  const now = await read($, look)

  return barLookFor(now.theme, isLightLook(now, await read($, lightMode)))
}
// Which page of the Mods tab is showing: each is short, so the bar never has to scroll.
const page = atom({ plugin: 'cozy-claude', key: 'page' } as const, 'look')
const PAGES = [['look', 'Look'], ['sound', 'Sound'], ['chat', 'Chat'], ['eyes', 'Eyes'], ['tabs', 'Tabs & extras']] as const

const BACKGROUNDS = Object.keys(SCENES)
const FIRST_LOOK: Look = {
  background: 'winter', blur: false, weather: true, place: '', sky: null, buddy: true, retro: false, todo: true,
  today: true, prompts: true, notes: true, commands: true, hidden: false, sound: true, volume: 'quiet', done: true,
  theme: 'auto', answerBar: true, readAnswer: true, zoom: 'fill', glow: true,
  calm: 'vivid', tint: 'normal', textSize: 'normal',
}
// Eyes: whether the background holds still (calm), and the chat's text size and
// line spacing (the app's own for normal). Before 1.2.2, Soft and Calm also made
// the glass more solid: they carry over as Strong and Full tint.
const CALMS = { vivid: 0.6, soft: 0.75, calm: 0.88 } as const
// Eyes: how solid the tinted glass between the background and the chat is, from
// none at all (the picture shows through as it is) to full, the most solid there was.
// Normal is each look's own: the app's 0.6, a color theme's frost, retro's 0.85.
export const TINTS = { none: 0, faint: 0.2, light: 0.4, normal: undefined, strong: 0.75, full: 0.88 } as const
export const TINT_NAMES: [Tint, string][] = [['none', 'None'], ['faint', 'Faint'], ['light', 'Light'], ['normal', 'Normal'], ['strong', 'Strong'], ['full', 'Full']]
export const glassOpacity = (tint: Tint, own: number) => TINTS[tint] ?? own
// The glass of a color theme in dark mode, a little more solid than vivid.
export const DEEP_GLASS = 0.74
const TEXT_SIZES = { normal: undefined, larger: { fontSize: 17, lineHeight: 27 }, largest: { fontSize: 19, lineHeight: 31 } } as const
const RETRO_SIZES = { normal: { fontSize: 14, lineHeight: 22 }, larger: { fontSize: 16, lineHeight: 26 }, largest: { fontSize: 18, lineHeight: 29 } } as const

// How far your own picture is zoomed out: the share of the window it fills.
const ZOOMS = { fill: 1, out: 0.8, far: 0.62 } as const
type Flag = 'blur' | 'buddy' | 'retro' | 'today' | 'todo' | 'weather' | 'prompts' | 'notes' | 'commands' | 'hidden' | 'sound' | 'done' | 'answerBar' | 'readAnswer' | 'glow'
const FLAGS: Flag[] = ['blur', 'buddy', 'retro', 'today', 'todo', 'weather', 'prompts', 'notes', 'commands', 'hidden', 'sound', 'done', 'answerBar', 'readAnswer', 'glow']
// Themes, on the Chat page: one pick that colors as much of Claude as a mod can reach.
// Match Claude keeps the app's own colors and its light or dark setting. Light and
// Dark set that mode for the chat. A color theme tints the chat in Claude's own light
// or dark mode: the page, panels and menus, buttons and links, the frosted glass over
// a background (which the sidebar and top bar are drawn with too), your message bubbles
// with a soft glow, and the bar and its edge.
export const THEMES: Theme[] = ['auto', 'light', 'dark', 'orange', 'red', 'pink', 'purple', 'blue', 'green']
const THEME_NAMES: Record<Theme, string> = {
  auto: 'Match Claude', light: 'Light', dark: 'Dark', orange: 'Orange', red: 'Red', pink: 'Pink', purple: 'Purple', blue: 'Blue', green: 'Green',
}
// Each color theme's own color: the bubbles' outline, the bar's edge and Claude's accent.
export const LINES: Partial<Record<Theme, `#${string}`>> = {
  orange: '#d97757', red: '#e5534b', pink: '#e86aa6', purple: '#9b6bdf', blue: '#4a90e2', green: '#3ddc6a',
}
// The switches in the Mods tab. A file holds them, so every chat follows along.
const look = atom({ plugin: 'cozy-claude', key: 'look' } as const, FIRST_LOOK, { shape: 'look-13' })
// Your own picture, made into a background (picture.ts): 'mine' in the list.
// Kept in its own file; the beat redraws the backdrop when it changes.
let picture: Picture | null = null
const pictureBeat = atom({ plugin: 'cozy-claude', key: 'pictureBeat' } as const, 0)
// What the picture maker is up to, for the Look page.
const pictureNote = atom({ plugin: 'cozy-claude', key: 'pictureNote' } as const, '')

export const { theme: GREEN, problems } = makeColors({
  label: 'Retro computer',
  only: 'dark',
  roles: { accent: '#3ddc6a', danger: '#e0604c', success: '#4fd07a', warning: '#d9b13b', pro: '#7fd6a0' },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#050b06',
        'surface-1': '#0a130c',
        'surface-2': '#0e1a10',
        'surface-3': '#132216',
        'text-primary': '#5bff86',
        'text-secondary': '#45d86d',
        'text-muted': '#36b259',
      },
    },
  },
})

// Blends a color toward another: share 0 keeps it, 1 is all the other.
export const mix = (color: string, toward: string, share: number): `#${string}` => {
  const parts = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16))
  const [a, b] = [parts(color), parts(toward)]

  return `#${a.map((one, i) => Math.round(one + ((b[i] ?? 0) - one) * share).toString(16).padStart(2, '0')).join('')}`
}

// Your message is a speech bubble, as in a messaging app, with its tail at the
// bottom right: a thin outline in your bubble color around a dark shade of it.
// Over a background the app always lays a second copy of backgroundColor under
// the words, a box 4 px past the padding, to keep them readable: a see-through
// shade there doubles up and shows as a lighter box inside the bubble. So the
// shade is solid, and the box is the same color as the bubble around it. Claude's
// replies get no bubble. A drawing 34 by 22, cut in nine at the padding.
const PAD = { top: 10, bottom: 10, near: 14, tail: 18 }
const BODY = 'M10 0H20A10 10 0 0 1 30 10V12C30 17 31.5 20 34 22C30 22 27 21.5 25 20.5C23.5 21.5 22 22 20 22H10A10 10 0 0 1 0 12V10A10 10 0 0 1 10 0Z'
// The same outline drawn half a unit in, so the edge of the drawing doesn't
// cut the line in half.
const EDGE = 'M10 0.5H20A9.5 9.5 0 0 1 29.5 10V12C29.5 17.2 31 20.3 32.6 21.5C29.6 21.4 27 20.9 25 19.9C23.4 21 21.9 21.5 20 21.5H10A9.5 9.5 0 0 1 0.5 12V10A9.5 9.5 0 0 1 10 0.5Z'
type Under = 'tint' | 'solid'

const channels = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16))

// A dark, solid shade of the bubble color, under white words.
export const shadeOf = (line: `#${string}` | undefined) =>
  `#${channels(line ?? '#8a8f98').map(one => Math.round(one * 0.28 + 11 * 0.72).toString(16).padStart(2, '0')).join('')}` as `#${string}`

// How bright a color looks, 0 to 1.
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map(one => {
    const c = one / 255

    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })

  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)
}

// The outline: the bubble color, darkened just enough that white words would
// still read on it.
export const outlineOf = (line: `#${string}` | undefined) => {
  let rgb = channels(line ?? '#8a8f98')
  while (1.05 / (luminance(rgb) + 0.05) < 4.6) rgb = rgb.map(one => Math.floor(one * 0.92))

  return `#${rgb.map(one => one.toString(16).padStart(2, '0')).join('')}` as `#${string}`
}

// Light mode's bubble, to match the frosted white bar: the bubble color, mostly white.
export const paleOf = (line: `#${string}` | undefined) =>
  `#${channels(line ?? '#8a8f98').map(one => Math.round(one * 0.14 + 255 * 0.86).toString(16).padStart(2, '0')).join('')}` as `#${string}`

// A color's hue, 0 to 360, and a color from hue, saturation and lightness (0 to 1).
const hueOf = (hex: string) => {
  const [r = 0, g = 0, b = 0] = channels(hex).map(one => one / 255)
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)]
  const spread = max - min

  if (spread === 0) return 0
  const sixth = max === r ? ((g - b) / spread) % 6 : max === g ? (b - r) / spread + 2 : (r - g) / spread + 4

  return (sixth * 60 + 360) % 360
}
const hsl = (hue: number, saturation: number, lightness: number): `#${string}` => {
  const a = saturation * Math.min(lightness, 1 - lightness)
  const part = (n: number) => {
    const k = (n + hue / 30) % 12

    return Math.round(255 * (lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
  }

  return `#${[part(0), part(8), part(4)].map(one => one.toString(16).padStart(2, '0')).join('')}`
}

// A color theme's frost: the see-through glass over the background takes its color.
// The app draws the left sidebar and the top bar with that same glass (the top bar a
// little thinner), so all three warm up together. Dark mode gets a deep shade of the
// color, light mode a pale one, each a little more solid than the app's own 0.6 so the
// color holds up against a bright picture behind it.
export const LIGHT_FROST = 0.66
export const frostOf = (theme: Theme, light: boolean) => {
  const line = LINES[theme]

  if (line === undefined) return undefined
  const hue = hueOf(line)

  return light ? { tint: hsl(hue, 0.9, 0.88), opacity: LIGHT_FROST } : { tint: hsl(hue, 0.55, 0.15), opacity: DEEP_GLASS }
}

// A color theme's palette for the whole app, light and dark, made once and kept:
// grays taken from its hue (the page darkest, then cards, panels and menus), its
// color as the accent, and red, green, amber and purple nudged toward it.
const palettes = new Map<Theme, { theme: ThemeColors; problems: string[] }>()
export function paletteOf(theme: Theme) {
  const line = LINES[theme]

  if (line === undefined) return undefined
  const made = palettes.get(theme)

  if (made !== undefined) return made
  const hue = hueOf(line)
  const tuned = (base: string) => mix(base, line, 0.15)
  const fresh = makeColors({
    label: `Cozy ${THEME_NAMES[theme]}`,
    roles: { accent: line, danger: tuned('#d9534f'), success: tuned('#3fa860'), warning: tuned('#d19a2a'), pro: tuned('#8f6bd6') },
    light: {
      gray: {
        anchors: {
          'surface-0': hsl(hue, 0.38, 0.92),
          'surface-1': hsl(hue, 0.45, 0.95),
          'surface-2': hsl(hue, 0.5, 0.975),
          'text-primary': hsl(hue, 0.3, 0.12),
          'text-secondary': hsl(hue, 0.18, 0.28),
          'text-muted': hsl(hue, 0.12, 0.38),
        },
      },
    },
    dark: {
      gray: {
        anchors: {
          'surface-0': hsl(hue, 0.22, 0.08),
          'surface-1': hsl(hue, 0.2, 0.105),
          'surface-2': hsl(hue, 0.18, 0.13),
          'surface-3': hsl(hue, 0.16, 0.15),
          'text-primary': hsl(hue, 0.25, 0.945),
          'text-secondary': hsl(hue, 0.14, 0.8),
          'text-muted': hsl(hue, 0.1, 0.67),
        },
      },
    },
  })
  palettes.set(theme, fresh)

  return fresh
}

const speech = (line: `#${string}` | undefined, light = false, glow = false) => ({
  // Dark mode: light words on a dark bubble. Light mode: dark words on a pale one, like the bar.
  color: light ? ('#1f1f1f' as const) : ('#ffffff' as const),
  // A color theme gives the bubble a soft glow of its color; it follows the bubble's outline.
  // Light mode needs more of it to show at all on a pale page.
  ...(glow && line !== undefined ? { shadow: { blur: 18, color: `${line}${light ? '99' : '80'}` as `#${string}` } } : {}),
  // The app's box under the words: the very same color as the bubble.
  backgroundColor: light ? paleOf(line) : shadeOf(line),
  fill: {
    vector: {
      viewBox: [34, 22] as const,
      slice: [PAD.top, PAD.tail, PAD.bottom, PAD.near] as const,
      paths: [
        { d: BODY, color: light ? paleOf(line) : shadeOf(line) },
        { d: EDGE, color: light ? (line ?? '#8a8f98') : outlineOf(line), strokeWidth: 1 },
      ],
    },
  },
  paddingTop: PAD.top,
  paddingBottom: PAD.bottom,
  paddingLeft: PAD.near,
  paddingRight: PAD.tail,
})

const themeOf = (now: Look, under: Under = 'tint', claudeLight = false): ThemeSetArgs | undefined => {
  const isDark = now.retro || now.background === 'stars'
  const line = LINES[now.theme]
  void under
  const light = isLightLook(now, claudeLight)
  // The glow around your messages can be turned off on the Chat page.
  const bubble = speech(line, light, now.glow)
  // Retro brings its own green screen; a color theme tints everything else.
  const colors = now.retro ? GREEN : paletteOf(now.theme)?.theme
  // A color theme's glass takes its color, in light and dark mode: retro keeps its own.
  const frost = now.retro ? undefined : frostOf(now.theme, light)
  // A dark scene or retro is always dark; Light and Dark pick their mode.
  const scheme = isDark ? 'dark' : now.theme === 'light' || now.theme === 'dark' ? now.theme : undefined
  const sized = TEXT_SIZES[now.textSize]
  const style: ThemeStyle = {
    ...(now.retro
      ? {
          Text: { fontFamily: ['mono'], ...RETRO_SIZES[now.textSize] },
          Heading: { fontFamily: ['mono'] },
          ToolUse: { fontFamily: ['mono'] },
        }
      : sized === undefined
        ? {}
        : { Text: { ...sized } }),
    UserMessage: sized === undefined || now.retro ? bubble : { ...bubble, ...sized },
  }
  // Your own picture, once it is gone, leaves no background.
  const background = now.background === 'mine' && picture === null ? 'none' : now.background
  const ambience = !now.sound || background === 'none'
    ? undefined
    : background === 'mine'
      ? mixFor(picture?.sounds ?? [], now.volume)
      : ambienceFor(background, now.weather ? now.sky?.fall : undefined, now.volume)
  const wanted: ThemeSetArgs = {
    ...(background === 'none'
      ? {}
      : { backdrop: { scene: background, glass: { blur: now.blur ? 10 : 0, opacity: glassOpacity(now.tint, now.retro ? 0.85 : (frost?.opacity ?? 0.6)), ...(frost === undefined ? {} : { tint: frost.tint }) } } }),
    ...(scheme === undefined ? {} : { overrideColorScheme: scheme }),
    ...(colors === undefined ? {} : { colors }),
    ...(Object.keys(style).length > 0 ? { style } : {}),
    ...(ambience === undefined ? {} : { sound: { ambience } }),
  }

  return Object.keys(wanted).length === 0 ? undefined : wanted
}

// What this module last asked the app to draw.
let drawn = ''
// What became of the last sound sent, for the Sound page.
let soundStatus = ''
// Which bubble the app took, for the Chat page.
let bubbleStatus = ''

async function draw($: EngineInterface, now: Look) {
  const light = await read($, lightMode)
  const wanted = themeOf(now, 'tint', light)
  const mark = JSON.stringify([light, now.background, now.background === 'mine' ? (picture?.made ?? 0) : 0, now.retro, now.blur, now.weather && now.sky, now.sound, now.volume, now.theme, now.calm, now.tint, now.glow, now.textSize])

  if (mark === drawn) {
    return
  }
  const isFirst = drawn === ''
  drawn = mark

  if (wanted !== undefined) {
    // An app that refuses the sound or the style still gets the rest.
    const { sound: _sound, ...quiet } = wanted
    const { style: _style, ...plain } = quiet
    // And one that refuses a theme's colors still gets its background.
    const { colors: _colors, ...bare } = plain

    let refusal = ''

    const solid = wanted

    for (const tried of [wanted, solid, quiet, plain, bare]) {
      try {
        const result = await $.theme.set(tried)

        bubbleStatus =
          tried === wanted
            ? 'Bubbles: on'
            : `The app refused the bubble style: ${refusal}`
        soundStatus =
          wanted.sound === undefined
            ? ''
            : tried !== wanted && tried !== solid
              ? `The app turned the sound down: ${refusal}`
              : result.isDrawn
                ? 'ready'
                : `The app isn't playing it yet: ${result.reason}`
        break
      } catch (error) {
        refusal ||= why(error)
        $.ui.log(`cozy-claude: ${why(error)}`, { to: 'debug' })
      }
    }
  } else if (!isFirst) {
    await $.theme.clear()
  }
}

async function lookFile($: EngineInterface) {
  return `${await homeOf($)}/.claude/cozy-claude.json`
}

// Anything missing or odd in the file falls back to how the mod starts out.
async function loadLook($: EngineInterface, file: string): Promise<Look> {
  if (!(await $.fs.exists(file))) {
    return FIRST_LOOK
  }
  const held: any = JSON.parse(await $.fs.read(file))
  const flag = (key: Flag) => (typeof held?.[key] === 'boolean' ? (held[key] as boolean) : FIRST_LOOK[key])
  const flags = Object.fromEntries(FLAGS.map(key => [key, flag(key)])) as Record<Flag, boolean>
  const isTheme = (value: unknown): value is Theme => typeof value === 'string' && (THEMES as string[]).includes(value)
  // Earlier versions kept one color for the bubbles and the bar's edge, and before that
  // one for each side: a color carries over as its theme, and gray or none as Match Claude.
  const older = [held?.bubble, held?.claudeLine !== 'off' ? held?.claudeLine : undefined, held?.youLine]
    .find(one => one === 'off' || one === 'gray' || (isTheme(one) && LINES[one] !== undefined))

  return {
    ...flags,
    volume: Object.keys(VOLUMES).includes(held?.volume) ? (held.volume as Volume) : FIRST_LOOK.volume,
    theme: isTheme(held?.theme) ? held.theme : isTheme(older) ? older : FIRST_LOOK.theme,
    zoom: Object.keys(ZOOMS).includes(held?.zoom) ? (held.zoom as Look['zoom']) : FIRST_LOOK.zoom,
    calm: Object.keys(CALMS).includes(held?.calm) ? (held.calm as Look['calm']) : FIRST_LOOK.calm,
    tint: Object.keys(TINTS).includes(held?.tint)
      ? (held.tint as Tint)
      : held?.calm === 'calm' ? 'full' : held?.calm === 'soft' ? 'strong' : FIRST_LOOK.tint,
    textSize: Object.keys(TEXT_SIZES).includes(held?.textSize) ? (held.textSize as Look['textSize']) : FIRST_LOOK.textSize,
    background:
      held?.background === 'none' || held?.background === 'mine' || BACKGROUNDS.includes(held?.background)
        ? held.background
        : FIRST_LOOK.background,
    place: typeof held?.place === 'string' ? held.place.slice(0, 80) : '',
    sky:
      FALLS.concat('none').includes(held?.sky?.fall) && [0, 1, 2, 3].includes(held?.sky?.clouds) && typeof held?.sky?.night === 'boolean'
        ? {
            fall: held.sky.fall, clouds: held.sky.clouds, night: held.sky.night,
            ...(typeof held.sky.fog === 'boolean' ? { fog: held.sky.fog } : {}),
            ...(typeof held.sky.snow === 'boolean' ? { snow: held.sky.snow } : {}),
          }
        : null,
  }
}

async function pictureFile($: EngineInterface) {
  return `${await homeOf($)}/.claude/cozy-claude-picture.json`
}

// Picks up a picture made in another chat, or a new one.
async function refreshPicture($: EngineInterface) {
  try {
    const file = await pictureFile($)
    const held = (await $.fs.exists(file)) ? pictureFrom(JSON.parse(await $.fs.read(file))) : null

    if ((held?.made ?? -1) !== (picture?.made ?? -1)) {
      picture = held
      await update($, pictureBeat, beat => beat + 1)
      drawn = ''
      await draw($, await read($, look))
    }
  } catch {
    // Half written, or damaged: keep the picture on screen.
  }
}

// The picture's bytes, read slice by slice while its message is being sent.
async function mediaOf($: EngineInterface, id: string): Promise<{ base64: string; mediaType: string } | undefined> {
  let [base64, mediaType, offset] = ['', 'image/png', 0]

  for (let slices = 0; slices < 64; slices++) {
    const media = await $.prompt.media({ id, offset })

    if (typeof media.base64 !== 'string') {
      return undefined
    }
    base64 += media.base64
    mediaType = media.mediaType
    if (media.next === undefined) {
      return { base64, mediaType }
    }
    offset = media.next
  }

  return undefined
}

// The picture, shrunk to a small BMP by the computer's own picture tool: sips
// on a Mac, .NET's drawing on Windows.
async function pixelsOf($: EngineInterface, input: string, output: string) {
  const tries = [
    ['/usr/bin/sips', '-s', 'format', 'bmp', '-Z', String(MOST_WIDE), input, '--out', output],
    [
      'powershell',
      '-NoProfile',
      '-Command',
      `Add-Type -AssemblyName System.Drawing; $i=[System.Drawing.Image]::FromFile('${input}'); $s=[Math]::Min(1,${MOST_WIDE}/[Math]::Max($i.Width,$i.Height)); $b=New-Object System.Drawing.Bitmap($i,[int][Math]::Max(1,$i.Width*$s),[int][Math]::Max(1,$i.Height*$s)); $b.Save('${output}',[System.Drawing.Imaging.ImageFormat]::Bmp)`,
    ],
  ]

  for (const argv of tries) {
    try {
      const done = await $.process.run(argv)

      if (done.exitCode === 0 && (await $.fs.exists(output))) {
        const { base64 } = (await $.fs.read(output, { as: 'bytes' })) as { base64: string }

        return readBmp(fromBase64(base64))
      }
    } catch {
      // Not this computer's tool: try the next.
    }
  }
  throw new Error('this computer could not open the picture. Try a PNG or JPEG')
}

// Claude's look at the picture: a name, sounds and animations that fit it.
// Without an answer the picture still becomes a background, with a breeze.
async function lookAt($: EngineInterface, media: { base64: string; mediaType: string }): Promise<Seen> {
  const sounds = Object.keys(MIXES)

  try {
    const answer = await $.model.complete({
      model: 'sonnet',
      maxTokens: 600,
      schema: SHAPE(sounds),
      prompt: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: media.mediaType, data: media.base64 } },
            { type: 'text', text: ASK(sounds) },
          ],
        },
      ],
    })

    if (answer.isAnswered) {
      return seenFrom(answer.text, sounds)
    }
  } catch {
    // No answer: the plain version below.
  }

  return { name: 'Picture', sounds: ['breeze'], effects: [] }
}

async function makeBackground($: EngineInterface, media: { base64: string; mediaType: string }) {
  const home = await homeOf($)
  const kind = media.mediaType.split('/')[1]?.replace(/[^a-z]/g, '') || 'png'
  const [input, output] = [`${home}/.claude/cozy-claude-picture-in.${kind}`, `${home}/.claude/cozy-claude-picture-in.bmp`]

  await update($, pictureNote, () => 'Making your background. This takes about half a minute...')
  $.ui.toast('Making your background from your picture. This takes about half a minute.')

  try {
    await $.fs.write(input, { base64: media.base64 })
    const [pixels, seen] = await Promise.all([pixelsOf($, input, output), lookAt($, media)])
    let seed = 7

    for (let i = 0; i < media.base64.length; i += 997) {
      seed = (seed * 31 + media.base64.charCodeAt(i)) | 0
    }
    // Snow 1, Snow 2: how many of each word, kept across chats.
    const held = await $.store.get('pictureNames').catch(() => undefined)
    const named = namedPicture(seen.name, typeof held === 'object' && held !== null ? (held as Record<string, number>) : {})
    await $.store.set('pictureNames', named.counts).catch(() => undefined)
    const made: Picture = { name: named.name, svg: drawPicture(pixels, seen.effects, seed), sounds: seen.sounds, made: await $.clock.now() }

    await $.fs.write(await pictureFile($), JSON.stringify(made) + '\n')
    picture = made
    await update($, pictureBeat, beat => beat + 1)
    await update($, pictureNote, () => '')
    await changeLook($, held => ({ ...held, background: 'mine' }))
    drawn = ''
    await draw($, await read($, look))
    $.ui.toast(`Your background "${made.name}" is ready!`)
  } catch (error) {
    await update($, pictureNote, () => `Couldn't make that one: ${why(error)}.`)
    $.ui.toast(`Couldn't make your background: ${why(error)}.`)
  } finally {
    await $.fs.remove(input).catch(() => undefined)
    await $.fs.remove(output).catch(() => undefined)
  }
}

// The computer's own Open window, for a picture: Finder's on a Mac, File
// Explorer's on Windows. Null when the person closes it without picking one.
async function choosePicture($: EngineInterface): Promise<string | null> {
  const tries = [
    ['/usr/bin/osascript', '-e', 'POSIX path of (choose file with prompt "Pick a picture for your background" of type {"public.image"})'],
    [
      'powershell',
      '-NoProfile',
      '-STA',
      '-Command',
      "Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.OpenFileDialog; $d.Title='Pick a picture for your background'; $d.Filter='Pictures|*.png;*.jpg;*.jpeg;*.gif;*.bmp;*.webp;*.heic;*.tif;*.tiff'; if($d.ShowDialog() -eq 'OK'){ $d.FileName }",
    ],
  ]

  for (const argv of tries) {
    let done

    try {
      // As long as the person takes to pick, up to ten minutes.
      done = await $.process.run(argv, { timeoutMs: 600000 })
    } catch {
      // Not this computer's window: try the next.
      continue
    }
    const path = done.stdout.trim()

    // Closed without a pick: on a Mac that is an error of its own (-128).
    return done.exitCode === 0 && path !== '' ? path : null
  }
  throw new Error('this computer has no Open window the mod knows')
}

// The picked file as a JPEG Claude can look at, made by the same picture tools.
async function pictureFromFile($: EngineInterface, path: string) {
  const out = `${await homeOf($)}/.claude/cozy-claude-picked.jpg`
  const tries = [
    ['/usr/bin/sips', '-s', 'format', 'jpeg', '-Z', '1568', path, '--out', out],
    [
      'powershell',
      '-NoProfile',
      '-Command',
      `Add-Type -AssemblyName System.Drawing; $i=[System.Drawing.Image]::FromFile('${path.replace(/'/g, "''")}'); $s=[Math]::Min(1,1568/[Math]::Max($i.Width,$i.Height)); $b=New-Object System.Drawing.Bitmap($i,[int][Math]::Max(1,$i.Width*$s),[int][Math]::Max(1,$i.Height*$s)); $b.Save('${out.replace(/'/g, "''")}',[System.Drawing.Imaging.ImageFormat]::Jpeg)`,
    ],
  ]

  try {
    for (const argv of tries) {
      try {
        const done = await $.process.run(argv, { timeoutMs: 60000 })

        if (done.exitCode === 0 && (await $.fs.exists(out))) {
          const { base64 } = (await $.fs.read(out, { as: 'bytes' })) as { base64: string }

          return { base64, mediaType: 'image/jpeg' }
        }
      } catch {
        // Not this computer's tool: try the next.
      }
    }
  } finally {
    await $.fs.remove(out).catch(() => undefined)
  }
  throw new Error('this computer could not open that picture. Try a PNG or JPEG')
}

// The Choose a picture button on Mods → Look. One at a time: a second click while
// the window is open or a picture is being made does nothing.
let isPicking = false

async function pickBackground($: EngineInterface) {
  if (isPicking) {
    return
  }
  isPicking = true
  await update($, pictureNote, () => 'Pick a picture in the window that just opened.')

  try {
    const path = await choosePicture($)

    if (path === null) {
      await update($, pictureNote, () => '')

      return
    }
    await update($, pictureNote, () => '')
    await makeBackground($, await pictureFromFile($, path))
  } catch (error) {
    await update($, pictureNote, () => `Couldn't make that one: ${why(error)}.`)
  } finally {
    isPicking = false
  }
}

async function showLook($: EngineInterface, now: Look) {
  if (JSON.stringify(await read($, look)) !== JSON.stringify(now)) {
    await update($, look, () => now)
  }
  await draw($, now)
}

// The very first start: save the settings so this shows once, and say where things are.
async function welcome($: EngineInterface) {
  try {
    const file = await lookFile($)

    if (await $.fs.exists(file)) {
      return
    }
    await $.fs.write(file, savedLook(FIRST_LOOK))
    $.ui.toast('Cozy Claude is on! Click Mods above the chat box to pick a background. For sound, click the speaker icon near the top of the chat window.')
  } catch {
    // Nothing to welcome with: the defaults still apply.
  }
}

async function refreshLook($: EngineInterface) {
  try {
    await showLook($, await loadLook($, await lookFile($)))
  } catch {
    // Half written by another chat, or damaged: keep what is on screen.
  }
}

// The file as saved: the Look, plus the older "bubble" color (a color theme's name, or
// "off") for mods that read it, such as the note box, and Cozy copies from before themes.
export const savedLook = (now: Look) => JSON.stringify({ ...now, bubble: LINES[now.theme] === undefined ? 'off' : now.theme }, null, 2) + '\n'

async function changeLook($: EngineInterface, fn: (now: Look) => Look) {
  try {
    const file = await lookFile($)
    const now = fn(await loadLook($, file))
    await $.fs.write(file, savedLook(now))
    await showLook($, now)
  } catch (error) {
    $.ui.toast(`Could not switch that: ${why(error)}`)
  }
}

// Match my weather: the weather where the person said they are, or else at the Mac's
// rough area by its internet address, is painted onto the background they picked. Only the city's name or
// the area's coordinates, cut to about 10 km, go to the weather service.
const STATES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas',
  KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts',
  MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico',
  NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
  OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
  TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
  WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
}

// "Portland, OR" -> the Portland in Oregon, not the one in Maine.
async function findPlace($: EngineInterface, place: string) {
  const [name = '', ...rest] = place.split(',').map(part => part.trim())
  const hint = rest.join(' ').toLowerCase()
  const state = (STATES[hint.toUpperCase()] ?? hint).toLowerCase()
  const found = await $.http.fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=20&language=en&format=json`,
    { timeoutMs: 10000 },
  )
  const results: any[] = found.ok ? (JSON.parse(found.text).results ?? []) : []
  const fits = (one: any) =>
    hint === '' ||
    String(one.admin1 ?? '').toLowerCase().startsWith(state) ||
    String(one.country_code ?? '').toLowerCase() === hint ||
    String(one.country ?? '').toLowerCase().startsWith(hint)
  const best = results.find(fits)

  if (best === undefined) {
    throw new Error(`Could not find ${place}`)
  }

  return { latitude: Number(best.latitude), longitude: Number(best.longitude), city: String(best.name) }
}

async function guessPlace($: EngineInterface) {
  const found = await $.http.fetch('https://get.geojs.io/v1/ip/geo.json', { timeoutMs: 10000 })
  const where: any = found.ok ? JSON.parse(found.text) : {}

  return { latitude: Number(where.latitude), longitude: Number(where.longitude), city: typeof where.city === 'string' ? where.city : '' }
}

const weatherNote = atom({ plugin: 'cozy-claude', key: 'weatherNote' } as const, '')
const WEATHER_EVERY = 30 * 60 * 1000

const WORDS: Record<number, string> = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Fog',
  51: 'Drizzle', 53: 'Drizzle', 55: 'Drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
  61: 'Rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
  71: 'Snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow', 80: 'Showers', 81: 'Showers',
  82: 'Heavy showers', 85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorm',
  96: 'Thunderstorm', 99: 'Thunderstorm',
}

export type Reading = {
  code: number
  isDay: boolean
  month: number
  latitude: number
  snowDepth: number
  snowfall: number
  wet: number
  cloud: number
}

const FALLS = ['drizzle', 'rain', 'downpour', 'flurries', 'snow', 'blizzard']
const isSnowCode = (code: number) => (code >= 71 && code <= 77) || code === 85 || code === 86
const isWetCode = (code: number) => (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95

// What is falling right now, from the amounts first and the reported weather second.
const fallOf = ({ code, snowfall, wet }: Reading) => {
  if (snowfall > 0 || isSnowCode(code)) {
    return code === 75 || code === 86 || snowfall >= 1 ? 'blizzard' : code === 71 || code === 85 || snowfall < 0.2 ? 'flurries' : 'snow'
  }
  if (wet > 0 || isWetCode(code)) {
    return code === 65 || code === 67 || code === 82 || code >= 95 || wet >= 4 ? 'downpour' : (code >= 51 && code <= 57) || wet < 0.5 ? 'drizzle' : 'rain'
  }

  return 'none'
}

// The weather never swaps the scene the person picked: it is laid over it. What
// falls, how cloudy, whether it is night, fog, and snow lying on the ground.
export const skyFor = (now: Reading): Sky => ({
  fall: fallOf(now),
  clouds: now.cloud < 25 ? 0 : now.cloud < 60 ? 1 : now.cloud < 85 ? 2 : 3,
  night: !now.isDay,
  fog: now.code === 45 || now.code === 48,
  snow: now.snowDepth >= 0.02,
})

const VEIL = [0, 0.12, 0.22, 0.32]

// Lays live weather over a scene: its own rain and snow out, the real ones in, a
// gray veil for clouds, and its day or night colors whatever mode the app is in.
// Snow lying on the ground: white settling in pixel bands toward the bottom. Not on
// scenes already snowy, nor under water.
const SNOWLESS = ['winter', 'aquarium']
const SNOW_COVER = [
  [292, 0.1], [312, 0.18], [332, 0.28], [352, 0.4], [372, 0.52],
].map(([y, opacity]) => `<path class="qs" opacity="${opacity}" d="M-2000 ${y}h5000v20h-5000z"/>`).join('') + '<path class="qs" opacity="0.6" d="M-2000 392h5000v2000h-5000z"/>'
// Fog: a pale haze, thickest low down where it lies.
const FOG = [
  [140, 0.12], [200, 0.2], [260, 0.3], [320, 0.38],
].map(([y, opacity]) => `<path class="qf2" opacity="${opacity}" d="M-2000 ${y}h5000v60h-5000z"/>`).join('') + '<path class="qf2" opacity="0.42" d="M-2000 380h5000v2000h-5000z"/>'

export function dress(svg: string, sky: Sky | null, most: number, scene = '') {
  if (sky === null) {
    return svg
  }
  const ground = sky.snow === true && !SNOWLESS.includes(scene) ? SNOW_COVER : ''
  const haze = sky.fog === true && scene !== 'aquarium' ? FOG : ''
  const lighter: Record<string, string> = { downpour: 'rain', rain: 'drizzle', blizzard: 'snow', snow: 'flurries' }
  let fall: string | undefined = sky.fall
  const veil = VEIL[sky.clouds] ?? 0
  const lit = svg.replace(/light-dark\(([^,()]+),([^()]+)\)/g, (_, day: string, night: string) => (sky.night ? night : day).trim())

  for (;;) {
    const layer = fall === undefined ? undefined : LAYERS[fall]
    const css = `.wx{display:none}.qv{fill:${sky.night ? '#060a14' : '#7f8a97'};opacity:${veil}}.qs{fill:${sky.night ? '#b9c6dc' : '#f7fbff'}}.qf2{fill:${sky.night ? '#5d6878' : '#dfe5ea'}}${layer?.css ?? ''}`.replace(
      /light-dark\(([^,()]+),([^()]+)\)/g,
      (_, day: string, night: string) => (sky.night ? night : day).trim(),
    )
    const body = `${ground}${veil > 0 ? '<path class="qv" d="M-2000 -2000h5000v5000h-5000z"/>' : ''}${haze}${layer?.body ?? ''}`
    const out = lit.replace('</style>', `${css}</style>`).replace(/<\/svg>\s*$/, `${body}</svg>`)

    if (out.length <= most || fall === undefined) {
      return out
    }
    fall = lighter[fall]
  }
}

// Background motion in small steps, about 8 a second, the way pixel art moves.
// Gliding smoothly, a scene is drawn again some 60 times a second, and that is
// what made the chat lag; in steps it costs about what a still picture does.
const STEPS_A_SECOND = 8

export function stepped(svg: string, most = 131000) {
  const out = svg.replace(
    /animation:([\w-]+) ([\d.]+)s(?: (?:linear|ease-in-out|ease-out|ease-in|ease))?/g,
    (_, name: string, seconds: string) => `animation:${name} ${seconds}s steps(${Math.max(2, Math.round(Number(seconds) * STEPS_A_SECOND))})`,
  )

  // The app takes a backdrop of up to 131072 characters, and a strip of 64 KB.
  return out.length <= most ? out : svg
}

// Calm: no motion at all in the background, for tired eyes.
export const still = (svg: string) => svg.replace('<style>', '<style>*{animation:none!important}')

const describe = (now: Reading) => (now.snowDepth >= 0.02 ? `${Math.round(now.snowDepth * 39.37)} in of snow on the ground` : 'no snow on the ground')

async function checkWeather($: EngineInterface) {
  const { weather, place } = await read($, look)

  if (!weather) {
    return
  }
  try {
    const where = place.trim() === '' ? await guessPlace($) : await findPlace($, place)
    const latitude = Math.round(where.latitude * 10) / 10
    const longitude = Math.round(where.longitude * 10) / 10

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new Error('Could not check the weather right now')
    }
    const sky = await $.http.fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=weather_code,is_day,temperature_2m,rain,showers,snowfall,cloud_cover,snow_depth&temperature_unit=fahrenheit&timezone=auto`,
      { timeoutMs: 10000 },
    )
    const now: any = JSON.parse(sky.text).current
    const code = Number(now?.weather_code)

    if (!sky.ok || !Number.isFinite(code)) {
      throw new Error('no weather')
    }
    const number = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0)
    const reading: Reading = {
      code,
      isDay: now.is_day === 1,
      month: Number(String(now.time).slice(5, 7)) - 1,
      latitude,
      snowDepth: number(now.snow_depth),
      snowfall: number(now.snowfall),
      wet: number(now.rain) + number(now.showers),
      cloud: Number.isFinite(Number(now.cloud_cover)) ? Number(now.cloud_cover) : code >= 3 ? 100 : code * 30,
    }
    const seen = skyFor(reading)
    const city = where.city !== '' ? ` in ${where.city}` : ''
    const note = `${WORDS[code] ?? 'Weather'}, ${Math.round(Number(now.temperature_2m))}°F${city} · ${describe(reading)}`
    await update($, weatherNote, () => note)

    // Only while still switched on: a click may have turned it off meanwhile.
    const held = await read($, look)

    if (held.weather && JSON.stringify(held.sky) !== JSON.stringify(seen)) {
      await changeLook($, now => (now.weather ? { ...now, sky: seen } : now))
    }
  } catch (error) {
    const said = why(error)
    await update($, weatherNote, () => (said.startsWith('Could not') ? said : 'Could not check the weather right now'))
  }
}

// Retro typing: the newest reply types itself out behind a block cursor.
// The words of Claude's last message, so one already in the chat gets the cursor too.
const newest = atom({ plugin: 'cozy-claude', key: 'newest' } as const, '')
const beat = atom({ plugin: 'cozy-claude', key: 'beat' } as const, 0)
const seen = new Set<string>()
let isLive = false
let isTicking = false
let typed: { id: string; text: string; shown: number; blinks: number } | undefined

async function findNewest($: EngineInterface) {
  const rows = await $.session.messages({ last: 40 })

  if ('deny' in rows) {
    return
  }
  const text = rows.filter(one => one.role === 'assistant' && one.text.trim() !== '').at(-1)?.text.trim() ?? ''

  if (text !== (await read($, newest))) {
    await update($, newest, () => text)
  }
}

async function tick($: EngineInterface) {
  isTicking = false

  if (typed === undefined || !(await read($, look)).retro) {
    return
  }

  if (typed.shown < typed.text.length) {
    // Never longer than about five seconds, however long the reply.
    typed.shown += Math.max(3, Math.ceil(typed.text.length / 50))
    typed.blinks = 0
  } else {
    typed.blinks += 1
  }
  await update($, beat, n => (n + 1) % 1000)
  keepTicking($)
}

function keepTicking($: EngineInterface) {
  // After twenty minutes the cursor rests, lit, so an idle chat does no work.
  if (isTicking || typed === undefined || typed.blinks >= 2000) {
    return
  }
  isTicking = true
  $.clock.after(typed.shown < typed.text.length ? 100 : 600, () => tick($))
}

const withCursor = (text: string, shown: number, isLit: boolean) => {
  const isCut = shown < text.length
  const end = isCut && /[\ud800-\udbff]/.test(text.charAt(shown - 1)) ? shown + 1 : shown
  const part = text.slice(0, end).trimEnd()

  if (!isLit) {
    return part
  }
  // A cursor on the last line of a table or a code block would break it.
  const last = part.slice(part.lastIndexOf('\n') + 1).trim()

  return /^(\||```|~~~)/.test(last) ? `${part}\n\n█` : `${part} █`
}

async function show($: EngineInterface, wanted: Tab) {
  await update($, tab, () => wanted)

  if (wanted === 'mods') {
    $.clock.after(0, () => listMods($))
  }
  if (wanted === 'commands') {
    $.clock.after(0, () => learnCommands($))
  }
  if (wanted === 'today') {
    $.clock.after(0, () => refreshCalendar($))
  }
}

async function press($: EngineInterface, pressed: Tab) {
  await show($, (await read($, tab)) === pressed ? 'none' : pressed)
}

// Whether the bar had the person's focus when last drawn, and their last click or entry in it.
let hadFocus = false
let scrolledTo = 0
let actedAt = 0

async function close($: EngineInterface) {
  if ((await read($, tab)) !== 'none') {
    await update($, tab, () => 'none' as const)
  }
}

// Closes the tab once focus has really left. Finishing or deleting a task removes
// the very button that was clicked, which can look like leaving for a moment.
async function closeIfLeft($: EngineInterface) {
  if (!hadFocus && (await $.clock.now()) - actedAt > 500) {
    await close($)
  }
}

// The Answer bar: each finished turn's last words, remembered across chats by a
// short fingerprint, so the row that holds them gets the bar.
const answersBeat = atom({ plugin: 'cozy-claude', key: 'answersBeat' } as const, 0)
let answers: string[] = []
// The app's own read-aloud speaker, with an exclamation mark where its sound
// waves would be: this one reads just the important part.
const LOUD_ANSWER =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#8e8e93" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M17.5 7.5v6"/><circle cx="17.5" cy="17" r="0.6" fill="#8e8e93"/></svg>'
let lastAnswer = ''
let speaking: AbortController | undefined

export const fingerprint = (text: string) => {
  let hash = 5381

  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0
  }

  return `${text.length}:${(hash >>> 0).toString(36)}`
}

const isAnswer = (text: string) => {
  const words = text.trim()

  return words !== '' && (answers.includes(fingerprint(words)) || (words.length >= 20 && lastAnswer.endsWith(words)))
}

async function rememberAnswer($: EngineInterface, text: string) {
  const words = text.trim()

  if (words === '') {
    return
  }
  lastAnswer = words
  answers = [...answers.filter(one => one !== fingerprint(words)), fingerprint(words)].slice(-300)
  await $.store.set('answers', answers)
  await update($, answersBeat, n => (n + 1) % 1000)
}

// Markdown read as plain words: no code, table lines, links' addresses or marks.
export const spoken = (text: string) =>
  text
    .replace(/```[\s\S]*?```/g, ' ')
    .split('\n')
    .filter(line => !/^\s*\|?\s*:?-{3,}/.test(line))
    .map(line => line.replace(/\|/g, ', '))
    .join('\n')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`#>~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

async function readAloud($: EngineInterface, text: string) {
  const was = speaking
  speaking = undefined
  was?.abort()

  if (was !== undefined) {
    return
  }
  const stop = new AbortController()
  speaking = stop
  try {
    await $.audio.speak(spoken(text), { signal: stop.signal })
  } catch (error) {
    if (!stop.signal.aborted) {
      $.ui.toast(`Could not read it aloud: ${why(error)}`)
    }
  } finally {
    if (speaking === stop) {
      speaking = undefined
    }
  }
}

// Retro typing: the row's words as far as typed, behind the block cursor.
async function typing($: EngineInterface, e: any) {
  if (e.surface !== 'desktop' || !(await read($, look)).retro) {
    return e
  }
  const { text } = e.props

  if (!seen.has(e.requestId)) {
    seen.add(e.requestId)

    if (isLive && text.trim() !== '') {
      // The finished row of a reply already typing goes on from where it was.
      const isSame = typed !== undefined && text.startsWith(typed.text)
      typed = { id: e.requestId, text, shown: isSame ? (typed?.shown ?? 0) : 0, blinks: 0 }
    }
  }
  const last = await read($, newest)

  // Already in the chat, so nothing to type out: just rest the cursor at its end.
  if (!isLive && typed?.id !== e.requestId && text.trim() !== '' && last.endsWith(text.trim())) {
    typed = { id: e.requestId, text, shown: text.length, blinks: 0 }
  }

  if (typed === undefined || typed.id !== e.requestId) {
    return e
  }
  typed.text = text
  await read($, beat)
  keepTicking($)
  const { shown, blinks } = typed

  return { ...e, props: { ...e.props, text: withCursor(text, shown, blinks % 2 === 0) } }
}

async function setFloating($: EngineInterface, width: number) {
  if (width !== (await read($, floating))) {
    await update($, floating, () => width)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: OWN_COMMAND,
      description: 'Switch your mods on and off',
      immediate: true,
    })
    try {
      await $.command.register({
        name: 'todo',
        description: 'Open your to-do list, or add to it: /todo finish essay',
        immediate: true,
      })
    } catch {
      // Another mod already uses /todo: the To-do tab still works.
    }
    try {
      await $.command.register({
        name: ARCHIVE_WORD,
        description: 'Archive this chat now (typing archivesession on its own does the same)',
        immediate: true,
      })
    } catch {
      // Another mod already uses /archivesession: typing the word still works.
    }
    try {
      await $.tool.register({
        name: 'add_todos',
        description:
          "Adds tasks to the person's To-do list in the Cozy Claude bar above the message box. Use it when they ask you to add, save or remember tasks or homework as to-dos. A task may end with a due day the list understands, like 'essay friday', 'quiz tomorrow' or 'lab 1/15'.",
        inputSchema: {
          type: 'object',
          properties: { tasks: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 20 } },
          required: ['tasks'],
        },
        isDeferred: false,
        title: 'Add to-dos',
      })
    } catch {
      // No tools for mods here: the To-do tab still works.
    }
    try {
      await $.tool.register({
        name: 'set_up_today',
        description: SETUP_TOOL_ABOUT,
        inputSchema: {
          type: 'object',
          properties: {
            slots: {
              type: 'array',
              minItems: 1,
              maxItems: 3,
              description: 'The 1 to 3 things, in order. Replaces the current slots.',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string', description: 'Short, like "Guitar" or "Build"' },
                  emoji: { type: 'string' },
                  hint: { type: 'string', maxLength: 20, description: 'A tiny first step, at most 20 characters, like "10 min guitar"' },
                },
                required: ['name'],
              },
            },
            anchor: { type: 'string', description: 'The morning habit. Empty removes it.' },
            wake: { type: 'string', description: 'Wake-up time to aim for, like "7:30am". "none" removes it.' },
            reward: { type: 'string', description: 'What they enjoy after the first step, like "games". Empty removes it.' },
            reminders: { type: 'string', enum: ['off', 'gentle', 'nagbot'] },
            today: { type: 'array', maxItems: 3, items: { type: 'string' }, description: "Today's tiny steps, one per slot in order. An empty string leaves that slot as it is." },
            tomorrow: { type: 'array', maxItems: 3, items: { type: 'string' }, description: "Tomorrow's tiny steps, one per slot in order." },
            calendar_link: { type: 'string', description: "A calendar's private iCal link the person pasted, to show their events in Today." },
          },
        },
        isDeferred: false,
        title: "Set up Today's three",
      })
    } catch {
      // No tools for mods here: the bar's own buttons still work.
    }
    // A reload starts this mod again, with every change applied.
    await update($, waiting, () => false)
    // Claude's light or dark mode first, so the first drawing (refreshLook) matches it.
    await checkMode($, false)
    await welcome($)
    await refreshPicture($)
    await refreshLook($)
    await refreshTodos($)
    await refreshPlan($)
    await refreshLines($, 'notes')
    await refreshLines($, 'prompts')
    await refreshCommands($)
    $.clock.after(0, () => learnCommands($))
    const held = await $.store.get('answers').catch(() => [])
    answers = Array.isArray(held) ? held.filter((one): one is string => typeof one === 'string').slice(-300) : []
    await findNewest($)
    // Picks up what other chats, or Claude, change in either file.
    $.clock.every(5000, () => refreshTodos($))
    $.clock.every(5000, () => refreshPlan($))
    $.clock.after(0, () => checkNudge($))
    $.clock.every(60000, () => checkNudge($))
    $.clock.after(0, () => refreshCalendar($))
    $.clock.every(5 * 60000, () => refreshCalendar($))
    $.clock.every(60000, () => update($, minuteBeat, beat => beat + 1))
    $.clock.every(2000, () => checkStrip($))
    $.clock.every(5000, () => refreshLines($, 'notes'))
    $.clock.every(5000, () => refreshLines($, 'prompts'))
    $.clock.every(5000, () => refreshCommands($))
    $.clock.every(5000, () => refreshLook($))
    $.clock.every(5000, () => refreshPicture($))
    $.clock.every(MODE_EVERY, () => checkMode($))
    $.clock.after(0, () => checkWeather($))
    $.clock.every(WEATHER_EVERY, () => checkWeather($))

    return next(e)
  })

  // Every slash command you run goes to the top of the Commands tab's recent list.
  on('command.run', async ($, e, next) => {
    if (e.origin.kind !== 'plugin') {
      $.clock.after(0, () => changeCommands($, saved => used(saved, e.command)))
    }

    return next(e)
  })

  // Claude can add to your to-do list when you ask it to ("add these as to-dos"):
  // the tool is registered at session.start, above.
  on('tool.run', { tool: 'mcp__cozy-claude__add_todos' }, async ($, e) => {
    // The tool's own arguments sit beside `tool` in the call.
    const given = (e as any).tasks
    const tasks = Array.isArray(given) ? (given as unknown[]).filter((one): one is string => typeof one === 'string' && one.trim() !== '').slice(0, 20) : []

    for (const one of tasks) {
      await addTodo($, one.trim().slice(0, 200))
    }

    // The app takes a mod tool's result as text (or blocks), never an object.
    const told = `Added ${tasks.length} to the To-do list.`

    return { result: told, content: [{ type: 'text' as const, text: told }] }
  })

  // Claude sets up or changes Today's three (the description above says how).
  on('tool.run', { tool: 'mcp__cozy-claude__set_up_today' }, async ($, e) => {
    const given = e as any
    const problems: string[] = []
    const isChange = ['slots', 'anchor', 'wake', 'reward', 'reminders', 'today', 'tomorrow'].some(key => given[key] !== undefined)

    if (isChange) {
      const isSaved = await changePlan($, (held, today) => {
        const done = withSetup(held, given, today)
        problems.splice(0, problems.length, ...done.problems)

        return done.plan
      })

      if (!isSaved) {
        problems.push("Today's three couldn't be saved. Ask the person to try again.")
      }
    }
    if (typeof given.calendar_link === 'string' && given.calendar_link.trim() !== '') {
      if (!(await addLink($, given.calendar_link))) {
        problems.push(`calendar_link: ${await read($, calendarNote)}`)
      }
    }
    await refreshPlan($)
    const held = await read($, plan)
    const today = dayOf(new Date(await $.clock.now()))
    const calendar = await read($, day)
    const links = await read($, calendarLinks)
    const calendarStatus =
      links.length > 0
        ? `${links.length} calendar link${links.length === 1 ? '' : 's'} connected.`
        : calendar.access === 'ok'
          ? "The Mac calendar is connected: Today shows its events and finds free time between them."
          : calendar.access === 'denied'
            ? 'The Mac said no to calendar access. Either allow it (System Settings, Privacy & Security, Calendars, give Claude full access) or paste an iCal link.'
            : 'No calendar connected (not a Mac, or not read yet). Offer to connect one with an iCal link.'
    // Open the Today tab so the person sees what was set.
    if (isChange && isSetUp(held)) {
      $.clock.after(0, () => show($, 'today'))
    }
    const explain = isSetUp(held)
      ? [
          'What to explain, briefly and plainly (skip what they already know):',
          "- It lives in the Today tab, in the bar above the message box, above their calendar. Each slot has a box for today's tiny step; they click ○ to check it off, or Change to pick another.",
          '- The morning habit has its own ○ to check off.',
          '- Streaks: after 2 days in a row a slot shows "2 days in a row". Missing a day never scolds; it just starts a fresh count.',
          '- Free time: Today lists gaps of 30 minutes or more between calendar events, good moments for a step.',
          held.reward === undefined ? '- The first step done gets a little cheer in the bar.' : `- After the first step, the bar says ${held.reward} is theirs.`,
          held.nag === 'off'
            ? '- Reminders are off.'
            : `- Reminders (${held.nag}): the first time Claude opens each day, Today opens with the first step. After 7 PM, if tomorrow's three aren't picked, it opens on tomorrow.${held.nag === 'nagbot' ? ' Nagbot also checks in at 11 AM, 2 PM and 5 PM, a little firmer each time, until one step is done; then it leaves them be for the day.' : ''}`,
          "- Plan tomorrow (top of the tab) switches to tomorrow's three. Settings there changes reminders, the morning habit and the wake-up time.",
          '- They can ask you any time to change it, like "change Practice to Drawing" or "plan tomorrow with me".',
        ].join('\n')
      : "Not set up yet: ask the questions in this tool's description, then call it with slots and the rest."

    // Open to-dos, so Claude can pick steps from them when asked to choose.
    await refreshTodos($)
    const open = inOrder(await read($, todos)).filter(one => !one.isDone).slice(0, 15)
    const now = new Date(await $.clock.now())
    const todoList =
      open.length === 0
        ? 'To-dos: none open.'
        : `Open to-dos:\n${open.map(one => `- ${one.text}${one.due === undefined ? '' : ` (due ${dueLabel(one.due, now).label.toLowerCase()})`}`).join('\n')}`
    // Today's events and free time, for Claude's planning and the morning email.
    await refreshCalendar($)
    const clock = await $.clock.now()
    const events = daysOf(await read($, day), clock).today
    const timed = events.filter(one => !one.allDay)
    const free = freeTimes(events, clock, held.wake)
    const dayList = [
      `Today's events: ${events.length === 0 ? 'none' : [...events.filter(one => one.allDay).map(one => `${one.title} (all day)`), ...timed.map(one => `${clockOf(one.start)}–${clockOf(one.end)} ${one.title}`)].join('; ')}.`,
      `Free time left today: ${free.length === 0 ? 'none of 30 minutes or more' : free.map(one => one.label).join(', ')}.`,
    ].join('\n')
    const told = [summaryOf(held, today), todoList, dayList, `Calendar: ${calendarStatus}`, ...(problems.length > 0 ? [`Problems: ${problems.join(' ')}`] : []), explain].join('\n\n')

    return { result: told, content: [{ type: 'text' as const, text: told }] }
  })

  on('command.run', { command: OWN_COMMAND }, async $ => {
    if ((await read($, look)).hidden) {
      await changeLook($, now => ({ ...now, hidden: false }))
    }
    await show($, 'mods')

    return { text: 'Mods opened above the chat bar.' }
  })

  on('command.run', { command: ARCHIVE_WORD }, async $ => {
    const why = await tryArchive($)

    if (why === undefined) return { text: 'Archiving this session.' }
    // The app kept it: Claude is asked, so the app can show its own Archive
    // button. A moment later, since a command can't hand Claude a message
    // while it is still running.
    $.clock.after(0, () => void $.prompt.submit({ text: askClaude(why) }))

    return { text: "The app didn't archive this session straight away, so Claude will." }
  })

  on('command.run', { command: 'todo' }, async ($, e) => {
    const text = e.args.trim()

    if (text !== '') {
      return { text: (await addTodo($, text)) ? `Added: ${text}` : 'That task was not saved.' }
    }

    const held = await read($, look)

    if (!held.todo || held.hidden) {
      await changeLook($, now => ({ ...now, todo: true, hidden: false }))
    }
    await show($, 'todo')

    return { text: 'To-do list opened above the chat bar.' }
  })

  on('ui.press', async ($, e, next) => {
    actedAt = await $.clock.now()

    return next(e)
  })

  on('ui.input', async ($, e, next) => {
    actedAt = await $.clock.now()

    return next(e)
  })

  // Typing or sending a message is moving on from the tab too.
  on('prompt.edit', async ($, e, next) => {
    await close($)

    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    // Just "archivesession": the session is archived, Claude is not asked.
    if (isArchiveAsk(e)) {
      const why = await tryArchive($)

      if (why === undefined) return { drop: 'Archiving this session.' }

      return next({ ...e, context: [...(e.context ?? []), askClaude(why)] })
    }

    isLive = true
    await close($)
    // A picture with just "background": it becomes your background, and
    // Claude is not asked anything in the chat.
    const image = e.attachments?.find(one => one.type === 'image' && one.id !== undefined)

    if (image?.id !== undefined && e.command === undefined && isPictureAsk(e.text)) {
      const media = await mediaOf($, image.id)

      if (media !== undefined) {
        void makeBackground($, media)

        return { drop: 'Cozy Claude is making this picture into your background.' }
      }
    }

    return next(e)
  })

  on('turn.start', ($, e, next) => {
    isLive = true

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    // Only the main conversation's finished replies: not a helper's, a stop or an error.
    if (e.agentId === undefined && e.reason === 'answer') {
      await rememberAnswer($, e.answer)

      if ((await read($, look)).done) {
        void $.audio.play({ asset: 'sounds/done.wav' }).catch(() => undefined)
      }
    }
    // The last words can be drawn just after the turn ends.
    $.clock.after(1500, async () => {
      isLive = false
      await findNewest($)
    })

    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    await read($, pictureBeat)
    const isMine = e.props.scene === 'mine'
    const now = await read($, look)
    const scene = isMine ? (picture === null ? undefined : zoomed(picture.svg, ZOOMS[now.zoom])) : SCENES[e.props.scene]

    if (e.props.plugin !== 'cozy-claude' || scene === undefined || (e.surface !== 'desktop' && e.surface !== 'mobile')) {
      return next(e)
    }
    const { Svg } = $.ui.resolve(e)

    const drawn = stepped(dress(scene, now.weather && !isMine ? now.sky : null, 128000, e.props.scene))

    return <Svg source={now.calm === 'calm' ? still(drawn) : drawn} alt={isMine ? `Your picture in pixels: ${picture?.name}` : `Pixel-art ${e.props.scene} scene`} isInteractive />
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const drawn = await typing($, e)
    const now = await read($, look)
    await read($, answersBeat)

    if (!now.answerBar || e.props.isSummary === true || e.surface === 'terminal' || !isAnswer(e.props.text)) {
      return next(drawn)
    }
    const { Box, Button, Svg, Text } = $.ui.resolve(e)
    const words = e.props.text

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Text bold color="claude" size="footnote">
            Answer
          </Text>
          <Box flexGrow={1} height={0.2} backgroundColor="promptBorder" />
          {now.readAnswer && (
            <Button key={`speak-${e.requestId}`} plain dimColor label="Read the answer aloud" onPress={() => void readAloud($, words)}>
              <Svg source={LOUD_ANSWER} alt="Read the answer aloud" width={16} height={16} />
            </Button>
          )}
        </Box>
        {await next(drawn)}
      </Box>
    )
  })

  // While the bar is hidden: the critter on the chat bar's top-right corner, its
  // lower half cut off by the bar's edge, so it looks tucked in behind it.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop') {
      return next(e)
    }
    const now = await read($, look)
    const { Box, Client } = $.ui.resolve(e)
    // The spot starts 10 px right of the message box (about 1.3 cells). The strip's
    // region reaches left over the whole chat and down over the box's top row; the
    // Client finds the box there and lines up with it.
    const reach = Math.floor(e.props.floatColumns - e.props.maxColumns - GAP_CELLS)
    const width = e.props.floatRows >= 2 && reach >= 32 ? reach : 0

    // Drawing writes nothing: the width is saved just after, which redraws the bar.
    if (width !== (await read($, floating))) {
      $.clock.after(0, () => setFloating($, width))
    }

    await read($, minuteBeat)
    const upNext = now.today ? nextUp(await read($, day), await $.clock.now()) : undefined

    if (!now.hidden) {
      // With a tab open, the bar in the panel above holds the tabs instead.
      if (width === 0 || (await read($, tab)) !== 'none') {
        return next(e)
      }
      const tabs = [
        ['today', 'Today', now.today],
        ['todo', 'To-do', now.todo],
        ['prompts', 'Prompts', now.prompts],
        ['notes', 'Notes', now.notes],
        ['commands', 'Commands', now.commands],
        ['mods', 'Mods', true],
      ]
        .filter(([, , isOn]) => isOn)
        .map(([id, label]) => ({ id: id as string, label: label as string }))

      return (
        <Box width={0}>
          <Box position="absolute" anchor="above" right={GAP_CELLS} bottom={-1.5}>
            <Client
              key="strip"
              module="./tabs-client.tsx"
              props={{ tabs, look: await barLook($), edge: LINES[now.theme] ?? '#8a8f98', face: now.buddy, isWorking: e.props.isWorking, ...(upNext === undefined ? {} : { next: upNext }) }}
              width={width}
              height={4}
            />
          </Box>
        </Box>
      )
    }

    return (
      <Box width={0}>
        <Box position="absolute" anchor="above" right={GAP_CELLS + 2} bottom={-0.28}>
          <Client key="peek" module="./peek-client.tsx" width={6} height={1} />
        </Box>
      </Box>
    )
  })

  // A click on the peeking critter.
  on('ui.message', async ($, e, next) => {
    const data = e.data as any

    if (e.element === 'peek' && data?.show === true) {
      await changeLook($, held => ({ ...held, hidden: false }))
    }
    if (e.element === 'strip' && typeof data?.placed === 'boolean') {
      await hearStrip($, data.placed)
    }
    if (e.element === 'strip' && data?.hide === true) {
      await close($)
      await changeLook($, held => ({ ...held, hidden: true }))
    }
    if (e.element === 'strip' && ['today', 'todo', 'prompts', 'notes', 'commands', 'mods'].includes(data?.tab)) {
      actedAt = await $.clock.now()
      await press($, data.tab)
    }

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }
    const hasFocus = e.props.isFocused === true
    const offset = e.props.scroll?.offset ?? 0

    // Scrolling redraws the bar and can drop focus for a moment: that is using it, not leaving.
    if (offset !== scrolledTo) {
      scrolledTo = offset
      actedAt = await $.clock.now()
    }

    if (hadFocus && !hasFocus) {
      $.clock.after(200, () => closeIfLeft($))
    }
    hadFocus = hasFocus
    const { Box, Button: AppButton, Input, Text: AppText } = $.ui.resolve(e)
  const { fill: BAR_FILL, ink: BAR_INK, dim: BAR_DIM } = await barLook($)
    // Every word in the bar in a light color of its own, on its dark fill.
    const Text = ({ color, dimColor, children, ...rest }: any) => (
      <AppText {...rest} color={color ?? (dimColor ? BAR_DIM : BAR_INK)}>
        {children}
      </AppText>
    )
    // A plain button is words on the bar: the same light colors. Other buttons are
    // the app's own, with their own colors.
    const Button = ({ plain, dimColor, children, ...rest }: any) =>
      plain && [children].flat().every(one => typeof one === 'string' || typeof one === 'number') ? (
        <AppButton {...rest} plain>
          <AppText color={dimColor ? BAR_DIM : BAR_INK}>{children}</AppText>
        </AppButton>
      ) : (
        <AppButton {...rest} plain={plain} dimColor={dimColor}>
          {children}
        </AppButton>
      )
    const art = e.surface === 'desktop' ? $.ui.resolve(e) : undefined
    const now = await read($, look)
    const asked = await read($, tab)
    const isShown = { none: true, mods: true, today: now.today, todo: now.todo, prompts: now.prompts, notes: now.notes, commands: now.commands }
    const open = now.hidden || !isShown[asked] ? 'none' : asked
    const plain = e.requestId === NEW_SESSION && open === 'none' ? STRIPS[now.background] : undefined
    const moving = plain === undefined ? undefined : stepped(dress(plain, now.weather ? now.sky : null, 58000, now.background), 64000)
    const strip = moving !== undefined && now.calm === 'calm' ? still(moving) : moving
    const stripArt = art !== undefined && strip !== undefined && <art.Svg source={strip} alt={`Pixel-art ${now.background} strip`} />

    // Hidden: no bar at all. The critter peeks from the chat bar's corner instead (BesidePrompt).
    if (now.hidden) {
      return next(e)
    }
    const list = await read($, todos)
    await read($, minuteBeat)
    const calendar = await read($, day)
    const links = await read($, calendarLinks)
    const linkNote = await read($, calendarNote)
    const hidden = await read($, hiddenCalendars)
    const isCalendarsOpen = await read($, calendarsOpen)
    const held = await read($, plan)
    const shownDay = await read($, planDay)
    const stepField = await read($, planField)
    const isPlanSettings = await read($, planSettings)
    const clock = await $.clock.now()
    const nextEvent = now.today ? nextUp(calendar, clock) : undefined
    const firstUp = now.today ? firstStep(held, dayOf(new Date(clock))) : undefined
    const coming = nextEvent ?? (firstUp === undefined ? undefined : { text: `First: ${firstUp.text}`, isSoon: false })
    const field = await read($, added)
    const noted = await read($, notes)
    const saved = await read($, prompts)
    const kept = await read($, commands)
    const everyCommand = await read($, commandAbout)
    const about = new Map(everyCommand.map(one => [one.name, one.description]))
    const shownCommands = await read($, commandPage)
    const picked = await read($, commandPicked)
    const lineField = await read($, noteField)
    const installed = await read($, mods)
    const isWaiting = await read($, waiting)
    const shownPage = await read($, page)
    await read($, pictureBeat)
    const making = await read($, pictureNote)
    const left = list.filter(one => !one.isDone).length
    const today = new Date(await $.clock.now())
    const flip = (key: Flag) => async () => {
      await changeLook($, held => ({ ...held, [key]: !held[key] }))

      if (key === 'weather') {
        await checkWeather($)
      }
    }
    const note = await read($, weatherNote)
    const switches = [
      { id: 'weather', name: 'Match my weather', about: now.weather && note !== '' ? note : 'Adds the real rain, snow, clouds, fog and night near you to your scene', isOn: now.weather, flip: flip('weather') },
      { id: 'blur', name: 'Blur background', about: 'Softens the picture behind the chat', isOn: now.blur, flip: flip('blur') },
      { id: 'buddy', name: 'Claude buddy', about: 'A pixel friend above the chat bar', isOn: now.buddy, flip: flip('buddy') },
      { id: 'retro', name: 'Retro computer', about: 'Green text that types itself out', isOn: now.retro, flip: flip('retro') },
      { id: 'today', name: 'Today tab', about: "Your calendar: what's next and what's due", isOn: now.today, flip: flip('today') },
      { id: 'todo', name: 'To-do tab', about: 'Tasks, with due dates like "essay friday"', isOn: now.todo, flip: flip('todo') },
      { id: 'prompts', name: 'Prompts tab', about: 'Saved prompts you can drop into the chat bar', isOn: now.prompts, flip: flip('prompts') },
      { id: 'notes', name: 'Notes tab', about: 'A scratchpad shared by every chat', isOn: now.notes, flip: flip('notes') },
      { id: 'commands', name: 'Commands tab', about: 'Your pinned and recent slash commands, with what each does', isOn: now.commands, flip: flip('commands') },
      ...installed.map(one => ({ ...one, flip: () => void $.clock.after(0, () => flipMod($, one.id)) })),
    ]
    const chat = [
      { id: 'done', name: 'Done sound', about: 'A little beep when Claude finishes a reply', isOn: now.done, flip: flip('done') },
      { id: 'answerBar', name: 'Answer bar', about: 'Marks where the final answer starts in each reply', isOn: now.answerBar, flip: flip('answerBar') },
      { id: 'readAnswer', name: 'Read answer button', about: 'A speaker on the Answer bar that reads from there down', isOn: now.readAnswer, flip: flip('readAnswer') },
      { id: 'glow', name: 'Message glow', about: "A soft glow of your theme's color around your messages", isOn: now.glow, flip: flip('glow') },
    ]
    const heading = (words: string) => (
      <Text dimColor size="footnote">
        {words}
      </Text>
    )
    const rowsOf = (items: { id: string; name: string; about: string; isOn: boolean; flip: () => unknown }[]) => (
      <Box flexDirection="column">
        {items.map(one => (
          <Box key={`mod-${one.id}`} flexDirection="row" gap={1} alignItems="center">
            <Text dimColor={!one.isOn}>{one.name}</Text>
            <Box flexGrow={1} flexShrink={1}>
              {one.about !== '' && (
                <Text dimColor size="footnote" wrap="truncate-end">
                  {one.about}
                </Text>
              )}
            </Box>
            <Button key={`flip-${one.id}`} dimColor={!one.isOn} onPress={one.flip}>
              {one.isOn ? 'On' : 'Off'}
            </Button>
          </Box>
        ))}
      </Box>
    )
    // The theme row: Match Claude, Light, Dark, then each color, with a line on what it does.
    const themePicker = (
      <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
        <Text size="footnote">Theme</Text>
        {THEMES.map(one => (
          <Button
            key={`theme-${one}`}
            variant={now.theme === one ? 'primary' : 'secondary'}
            onPress={() => changeLook($, held => ({ ...held, theme: one }))}
          >
            {THEME_NAMES[one]}
          </Button>
        ))}
      </Box>
    )
    const themeNote =
      now.theme === 'auto'
        ? "Claude's own colors, light or dark as Claude is set."
        : now.theme === 'light' || now.theme === 'dark'
          ? `Claude's own colors, always ${now.theme} in every chat.`
          : now.retro
            ? `Retro keeps its green screen: ${THEME_NAMES[now.theme].toLowerCase()} colors your messages and the bar.`
            : `Claude's colors, the glass with the sidebar and top bar, your messages and the bar, all in ${THEME_NAMES[now.theme].toLowerCase()}. Light or dark follows Claude.`
    const lines = (which: Lines, items: Note[], onUse?: (text: string) => unknown) => (
      <Box flexDirection="column">
        {items.length === 0 && <Text dimColor>Nothing here yet.</Text>}
        {items.map(one => (
          <Box key={`${which}-row-${one.id}`} flexDirection="row" gap={1} alignItems="center">
            <Box flexGrow={1} flexShrink={1}>
              {onUse === undefined ? (
                <Text>{one.text}</Text>
              ) : (
                <Button key={`use-${one.id}`} plain onPress={() => onUse(one.text)}>
                  {one.text}
                </Button>
              )}
            </Box>
            <Button key={`${which}-delete-${one.id}`} plain dimColor onPress={() => changeLines($, which, all => all.filter(t => t.id !== one.id))}>
              ✕
            </Button>
          </Box>
        ))}
      </Box>
    )
    // One command: its name, what it does, and a button to pin or unpin it.
    const commandRow = (name: string, isPinned: boolean) => (
      <Box key={`command-row-${name}`} flexDirection="row" gap={1} alignItems="center">
        <Button key={`command-${name}`} plain onPress={() => useCommand($, name)}>
          {`/${name}`}
        </Button>
        <Box flexGrow={1} flexShrink={1}>
          <Text dimColor size="footnote" wrap="truncate-end">
            {about.get(name) ?? (about.size === 0 ? '' : 'Not in this chat right now')}
          </Text>
        </Box>
        <Box>
          <Button
            key={`${isPinned ? 'unpin' : 'pin'}-${name}`}
            plain
            dimColor
            label={isPinned ? `Unpin /${name}` : `Pin /${name}`}
            onPress={() => changeCommands($, all => (isPinned ? unpin(all, name) : pin(all, name)))}
          >
            {isPinned ? 'Unpin' : 'Pin'}
          </Button>
        </Box>
      </Box>
    )
    // Every command, grouped by where it comes from. Clicking a name shows what it
    // does above the list, with a button to put it in the message box.
    const allCommands = () => {
      if (everyCommand.length === 0) {
        return <Text dimColor>Loading the list of commands…</Text>
      }
      const groups = SOURCES.map(([source, title]) => [title, everyCommand.filter(one => one.source === source)] as const).filter(([, list]) => list.length > 0)
      const chosen = everyCommand.find(one => one.name === picked)

      return (
        <Box flexDirection="column" gap={1}>
          {chosen === undefined ? (
            <Text dimColor size="footnote">Click a command to see what it does.</Text>
          ) : (
            <Box key="command-about" flexDirection="row" gap={1} alignItems="center">
              <Box flexGrow={1} flexShrink={1}>
                <Text>{`/${chosen.name}: ${chosen.description || 'No description given.'}`}</Text>
              </Box>
              <Button key={`use-command-${chosen.name}`} variant="primary" onPress={() => useCommand($, chosen.name)}>
                Use it
              </Button>
            </Box>
          )}
          {groups.map(([title, list]) => (
            <Box key={`group-${title}`} flexDirection="column">
              <Text dimColor size="footnote">{title}</Text>
              <Box flexDirection="row" flexWrap="wrap" gap={1}>
                {list.map(one => (
                  <Button
                    key={`command-${one.name}`}
                    plain
                    dimColor={chosen !== undefined && chosen.name !== one.name}
                    onPress={() => update($, commandPicked, now => (now === one.name ? '' : one.name))}
                  >
                    {`/${one.name}`}
                  </Button>
                ))}
              </Box>
            </Box>
          ))}
        </Box>
      )
    }
    const adder = (which: Lines, placeholder: string) => (
      <Input
        key={`${which}-new-${lineField}`}
        placeholder={placeholder}
        submitLabel={which === 'prompts' ? 'save' : 'add'}
        autoFocus
        onSubmit={async value => {
          const text = value.trim()

          if (text !== '' && (await addLine($, which, text))) {
            await update($, noteField, n => n + 1)
          }
        }}
      />
    )
    const tabs: [Tab, string, boolean][] = [
      ['today', 'Today', now.today],
      ['todo', 'To-do', now.todo],
      ['prompts', 'Prompts', now.prompts],
      ['notes', 'Notes', now.notes],
      ['commands', 'Commands', now.commands],
      ['mods', 'Mods', true],
    ]

    const isFloating = (await read($, floating)) > 0 && e.requestId !== NEW_SESSION

    const edge = LINES[now.theme] ?? 'promptBorder'
    // The strip on the message box stands for the closed bar: nothing to draw here,
    // but only once the strip has said it is really there.
    if (isFloating && open === 'none' && (await read($, stripShown))) {
      return next(e)
    }
    const divider = <Box height={0.1} backgroundColor={edge} />

    return (
      <Box flexDirection="column" gap={1}>
        {stripArt}
        <Box flexDirection="column" gap={open === 'none' ? 0 : 1} borderStyle="round" borderColor={edge} backgroundColor={BAR_FILL} paddingX={1.5} paddingY={open === 'none' ? 0 : 0.5} overflow="hidden">
        {open === 'today' && (() => {
          // Today's three: a tiny first step for Build, Make and Practice, the
          // morning anchor, kind streaks, free time, and the reward.
          const todayKey = dayOf(new Date(clock))
          const isTomorrow = shownDay === 'tomorrow'
          const planKey = isTomorrow ? tomorrowOf(todayKey) : todayKey
          const picked = dayPlanOf(held, planKey)
          const bumpField = () => update($, planField, n => n + 1)
          const free = isTomorrow ? [] : freeTimes(daysOf(calendar, clock).today, clock, held.wake)
          const first = firstStep(held, planKey)
          // The desktop app draws every typing box at a fixed width, about 22
          // letters, so every hint in the bar is kept that short.
          const threeSection = !isSetUp(held) ? (
            <>
              <Text bold>Today's three</Text>
              <Text size="footnote" dimColor>
                Pick up to three things to make a little progress on each day, with one tiny step for each. Claude sets it up with you in a few questions.
              </Text>
              <Box flexDirection="row">
                <Button key="plan-setup" variant="primary" onPress={() => askSetup($)}>
                  Set up with Claude
                </Button>
              </Box>
            </>
          ) : (
            <>
              <Box flexDirection="row" gap={1} alignItems="center">
                <Box flexGrow={1} flexShrink={1}>
                  <Text bold>{isTomorrow ? "Tomorrow's three" : "Today's three"}</Text>
                </Box>
                <Button key="plan-day" plain dimColor onPress={() => update($, planDay, now => (now === 'today' ? 'tomorrow' : 'today'))}>
                  {isTomorrow ? 'Back to today' : 'Plan tomorrow'}
                </Button>
                <Button key="plan-settings" plain dimColor label="Today's three settings" onPress={() => update($, planSettings, isOpen => !isOpen)}>
                  {isPlanSettings ? '▾ Settings' : '▸ Settings'}
                </Button>
              </Box>
              {isPlanSettings && (
                <>
                  <Box flexDirection="row" gap={1} alignItems="center">
                    <Box flexGrow={1} flexShrink={1}>
                      <Text size="footnote" dimColor>Reminders: Gentle says hello each morning and reminds you about tomorrow at night. Nagbot also checks in at 11, 2 and 5 until a step is done.</Text>
                    </Box>
                    {NAGS.map(([nag, label]) => (
                      <Button key={`plan-nag-${nag}`} variant={held.nag === nag ? 'primary' : 'secondary'} onPress={() => changePlan($, now => ({ ...now, nag }))}>
                        {label}
                      </Button>
                    ))}
                  </Box>
                  <Box flexDirection="row" gap={1} alignItems="center">
                    <Box flexGrow={1} flexShrink={1}>
                      <Text size="footnote" dimColor>Change your three, reward or anything else by asking Claude.</Text>
                    </Box>
                    <Button key="plan-redo" onPress={() => askSetup($)}>
                      Ask Claude
                    </Button>
                  </Box>
                  <Input
                    key={`plan-anchor-${stepField}`}
                    label="Morning anchor"
                    placeholder="Type a new one"
                    submitLabel="save"
                    onSubmit={async value => {
                      if (await changePlan($, now => ({ ...now, anchor: value.trim().slice(0, 80) }))) {
                        await bumpField()
                      }
                    }}
                  />
                  <Input
                    key={`plan-wake-${stepField}`}
                    label="Wake-up time"
                    placeholder={held.wake === undefined ? 'Like 8:00 or 7:30am' : `${wakeLabel(held.wake)}, or "none"`}
                    submitLabel="save"
                    onSubmit={async value => {
                      const typed = value.trim().toLowerCase()
                      const wake = wakeFrom(typed)

                      if (typed !== 'none' && typed !== '' && wake === undefined) {
                        $.ui.toast('Try a time like 8:00 or 7:30am.')

                        return
                      }
                      if (await changePlan($, ({ wake: _, ...now }) => (wake === undefined ? now : { ...now, wake }))) {
                        await bumpField()
                      }
                    }}
                  />
                </>
              )}
              {held.anchor !== '' && (
                <Box key="plan-anchor-row" flexDirection="row" gap={1} alignItems="center">
                  <Button key="plan-anchor-check" plain dimColor={picked.anchor === true} label={`Morning: ${held.anchor}`} onPress={() => changePlan($, now => withAnchor(now, planKey, picked.anchor !== true))}>
                    {picked.anchor === true ? '✓' : '○'}
                  </Button>
                  <Box flexGrow={1} flexShrink={1}>
                    <Text dimColor={picked.anchor === true}>{`Morning: ${held.anchor}`}</Text>
                  </Box>
                  {held.wake !== undefined && <Text size="footnote" dimColor>{`up by ${wakeLabel(held.wake)}`}</Text>}
                </Box>
              )}
              {slotsOf(held).map(({ slot, name, hint, emoji }) => {
                const step = picked.steps[slot]
                const streak = streakLabel(streakOf(held, slot, todayKey))

                if (step === undefined) {
                  return (
                    <Input
                      key={`plan-${slot}-${planKey}-${stepField}`}
                      label={`${emoji} ${name}`.trim()}
                      placeholder={hint}
                      submitLabel="set"
                      onSubmit={async value => {
                        if (value.trim() !== '' && (await changePlan($, now => withStep(now, planKey, slot as Slot, value)))) {
                          await bumpField()
                        }
                      }}
                    />
                  )
                }
                const isFirst = !isTomorrow && first?.slot === slot

                return (
                  <Box key={`plan-row-${slot}`} flexDirection="row" gap={1} alignItems="center">
                    <Button
                      key={`plan-check-${slot}`}
                      plain
                      dimColor={step.isDone}
                      label={`${step.isDone ? 'Undo' : 'Done'}: ${step.text}`}
                      onPress={() => changePlan($, now => withDone(now, planKey, slot as Slot, !step.isDone))}
                    >
                      {step.isDone ? '✓' : '○'}
                    </Button>
                    <Box flexGrow={1} flexShrink={1}>
                      <Text dimColor={step.isDone} strikethrough={step.isDone} bold={isFirst}>
                        {`${emoji} ${name}: ${step.text}`.trim()}
                      </Text>
                    </Box>
                    {streak !== undefined && (
                      <Text key={`plan-streak-${slot}`} size="footnote" color="success">
                        {streak}
                      </Text>
                    )}
                    <Button key={`plan-change-${slot}`} plain dimColor onPress={() => changePlan($, now => withStep(now, planKey, slot as Slot, ''))}>
                      Change
                    </Button>
                  </Box>
                )
              })}
              {!isTomorrow && free.length > 0 && (
                <Text key="plan-free" size="footnote" dimColor>
                  {`Free time: ${free.map(one => one.label).join(' · ')}`}
                </Text>
              )}
              {!isTomorrow && Object.keys(picked.steps).length > 0 && (anyDone(held, todayKey) || held.reward !== undefined) && (
                <Text key="plan-reward" size="footnote" dimColor={!anyDone(held, todayKey)} color={anyDone(held, todayKey) ? 'success' : undefined}>
                  {anyDone(held, todayKey)
                    ? first === undefined
                      ? 'All done today. Great day! 🌟'
                      : held.reward === undefined
                        ? 'First thing done. Nice start! 🌱'
                        : `First thing done. Time for ${held.reward} 🎉`
                    : `After your first step: ${held.reward} 🎉`}
                </Text>
              )}
            </>
          )
          // Calendar links, for any computer: listed by site, never in full.
          // No box of its own either, so its typing box gets the full width.
          const linksSection = (
            <>
              <Text dimColor size="footnote">Calendar links</Text>
              {links.map((link, i) => (
                <Box key={`link-row-${i}`} flexDirection="row" gap={1} alignItems="center">
                  <Box flexGrow={1} flexShrink={1}>
                    <Text size="footnote">{linkLabel(link)}</Text>
                  </Box>
                  <Button key={`link-remove-${i}`} plain dimColor onPress={() => changeLinks($, all => all.filter(one => one !== link))}>
                    Remove
                  </Button>
                </Box>
              ))}
              <Input
                key={`calendar-link-${lineField}`}
                placeholder="Paste an iCal link"
                submitLabel="add"
                onSubmit={async value => {
                  if (value.trim() !== '' && (await addLink($, value))) {
                    await update($, noteField, n => n + 1)
                  }
                }}
              />
              {linkNote !== '' && (
                <Text color="warning" size="footnote">
                  {linkNote}
                </Text>
              )}
              <Text dimColor size="footnote">
                Google: Settings, your calendar, "Secret address in iCal format". Outlook: Settings, Calendar, Shared calendars, Publish, ICS link. iCloud: share the calendar as Public.
              </Text>
            </>
          )
          // The Mac's calendars, each on or off. Only on a Mac that let us look:
          // on Windows the list is empty and none of this is drawn.
          const macCalendars: MacCalendar[] = calendar.calendars ?? []
          const shared = new Set(macCalendars.filter((one, i) => macCalendars.findIndex(o => o.name === one.name) !== i).map(one => one.name))
          const calendarsSection = macCalendars.length > 0 && (
            <Box flexDirection="column">
              <Button key="calendars-toggle" plain dimColor onPress={() => update($, calendarsOpen, isOpen => !isOpen)}>
                {`${isCalendarsOpen ? '▾' : '▸'} Calendars on this Mac (${macCalendars.filter(one => !hidden.includes(one.id)).length} of ${macCalendars.length} shown)`}
              </Button>
              {isCalendarsOpen &&
                macCalendars.map(one => {
                  const isOn = !hidden.includes(one.id)

                  return (
                    <Box key={`calendar-row-${one.id}`} flexDirection="row" gap={1} alignItems="center">
                      <Box flexGrow={1} flexShrink={1}>
                        <Text size="footnote" dimColor={!isOn} wrap="truncate-end">
                          {shared.has(one.name) && one.account !== '' ? `${one.name} · ${one.account}` : one.name}
                        </Text>
                      </Box>
                      <Button key={`calendar-flip-${one.id}`} dimColor={!isOn} label={`${isOn ? 'Hide' : 'Show'} ${one.name}`} onPress={() => flipCalendar($, one.id)}>
                        {isOn ? 'On' : 'Off'}
                      </Button>
                    </Box>
                  )
                })}
            </Box>
          )
          if (calendar.access === 'none' && links.length === 0) {
            return (
              <Box flexDirection="column" gap={1}>
                {threeSection}
                <Text dimColor>Add your calendar: paste its private link below, and Today shows what's next.</Text>
                {linksSection}
              </Box>
            )
          }
          if (calendar.access === 'denied' && links.length === 0) {
            return (
              <Box flexDirection="column" gap={1}>
                {threeSection}
                <Text>Cozy Claude can't see your Mac's calendar yet.</Text>
                <Text dimColor size="footnote">Open System Settings, then Privacy & Security, then Calendars, and give Claude full access. Then click Try again. Or paste a calendar link below.</Text>
                <Button key="calendar-retry" onPress={() => refreshCalendar($)}>
                  Try again
                </Button>
                {linksSection}
              </Box>
            )
          }
          const { today: events, tomorrow } = daysOf(calendar, clock)
          const due = inOrder(list).filter(one => !one.isDone && one.due !== undefined && one.due <= dayOf(new Date(clock)))
          const allDay = events.filter(one => one.allDay)
          const timed = events.filter(one => !one.allDay)
          const firstTomorrow = tomorrow.find(one => !one.allDay)

          return (
            <Box flexDirection="column" gap={1}>
              {threeSection}
              <Text dimColor size="footnote">
                {new Date(clock).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}
                {allDay.length > 0 ? `: ${allDay.map(one => one.title).join(', ')}` : ''}
              </Text>
              <Box flexDirection="column">
                {calendar.access === 'unknown' && timed.length === 0 && <Text dimColor>Reading your calendar...</Text>}
                {calendar.access === 'ok' && timed.length === 0 && <Text dimColor>Nothing else on your calendar today.</Text>}
                {timed.map(one => {
                  const isPast = one.end <= clock
                  const isNow = one.start <= clock && one.end > clock

                  return (
                    <Box key={`event-${one.start}-${one.title}`} flexDirection="row" gap={1} alignItems="center">
                      <Text dimColor={isPast} bold={isNow}>
                        {clockOf(one.start)}
                      </Text>
                      <Box flexGrow={1} flexShrink={1}>
                        <Text dimColor={isPast} bold={isNow} wrap="truncate-end">
                          {one.title}
                        </Text>
                      </Box>
                      {!isPast && (
                        <Text size="footnote" dimColor={!isNow}>
                          {isNow ? `until ${clockOf(one.end)}` : untilLabel(one, clock)}
                        </Text>
                      )}
                    </Box>
                  )
                })}
              </Box>
              {due.length > 0 && (
                <Box flexDirection="column">
                  <Text dimColor size="footnote">Due today</Text>
                  {due.map(one => (
                    <Box key={`due-${one.id}`} flexDirection="row" gap={1} alignItems="center">
                      <Button key={`today-check-${one.id}`} plain onPress={() => changeTodos($, all => all.map(t => (t.id === one.id ? { ...t, isDone: true } : t)))}>
                        ○
                      </Button>
                      <Box flexGrow={1} flexShrink={1}>
                        <Text>{one.text}</Text>
                      </Box>
                      <Button key={`today-ask-${one.id}`} plain dimColor onPress={() => askAbout($, one)}>
                        Ask Claude
                      </Button>
                    </Box>
                  ))}
                </Box>
              )}
              {firstTomorrow !== undefined && (
                <Text dimColor size="footnote">{`Tomorrow: ${firstTomorrow.title} at ${clockOf(firstTomorrow.start)}`}</Text>
              )}
              {calendarsSection}
              {linksSection}
            </Box>
          )
        })()}
        {open === 'todo' && (
          <Box flexDirection="column" gap={1}>
            <Box flexDirection="column">
              {list.length === 0 && <Text dimColor>Nothing to do yet. Try "essay friday".</Text>}
              {inOrder(list).map(one => {
                const when = one.due === undefined || one.isDone ? undefined : dueLabel(one.due, today)

                return (
                  <Box key={`row-${one.id}`} flexDirection="row" gap={1} alignItems="center">
                    <Button
                      key={`check-${one.id}`}
                      plain
                      dimColor={one.isDone}
                      onPress={() => changeTodos($, all => all.map(t => (t.id === one.id ? { ...t, isDone: !one.isDone } : t)))}
                    >
                      {one.isDone ? '✓' : '○'}
                    </Button>
                    <Box flexGrow={1} flexShrink={1}>
                      <Text dimColor={one.isDone} strikethrough={one.isDone}>
                        {one.text}
                      </Text>
                    </Box>
                    {when !== undefined && (
                      <Text size="footnote" bold={when.isLate || when.isSoon} color={when.isLate ? 'error' : when.isSoon ? 'warning' : undefined} dimColor={!when.isLate && !when.isSoon}>
                        {when.label}
                      </Text>
                    )}
                    {!one.isDone && (
                      <Button key={`ask-${one.id}`} plain dimColor label={`Ask Claude to help with ${one.text}`} onPress={() => askAbout($, one)}>
                        Ask Claude
                      </Button>
                    )}
                    <Button key={`delete-${one.id}`} plain dimColor onPress={() => changeTodos($, all => all.filter(t => t.id !== one.id))}>
                      ✕
                    </Button>
                  </Box>
                )
              })}
            </Box>
            {/* The box gets the whole width, like the Notes box: squeezed into a row, its hint was cut off. */}
            <Input
              key={`new-${field}`}
              placeholder='Like "essay friday"'
              submitLabel="add"
              autoFocus
              onSubmit={async value => {
                const text = value.trim()

                if (text !== '' && (await addTodo($, text))) {
                  await update($, added, n => n + 1)
                }
              }}
            />
            {left < list.length && (
              <Box flexDirection="row" justifyContent="flex-end">
                <Button key="clear" plain dimColor onPress={() => changeTodos($, all => all.filter(t => !t.isDone))}>
                  Clear done
                </Button>
              </Box>
            )}
          </Box>
        )}
        {open === 'prompts' && (
          <Box flexDirection="column" gap={1}>
            {lines('prompts', saved, text => usePrompt($, text))}
            {adder('prompts', 'Save a prompt')}
          </Box>
        )}
        {open === 'commands' && (
          <Box flexDirection="column" gap={1}>
            <Box flexDirection="row" gap={2} alignItems="center">
              <Button key="commands-all" plain dimColor={shownCommands !== 'all'} onPress={() => update($, commandPage, () => 'all' as const)}>
                All commands
              </Button>
              <Button key="commands-mine" plain dimColor={shownCommands !== 'mine'} onPress={() => update($, commandPage, () => 'mine' as const)}>
                Pinned & recent
              </Button>
            </Box>
            {shownCommands === 'all' ? (
              allCommands()
            ) : (
              <Box flexDirection="column" gap={1}>
                <Box flexDirection="column">
                  <Text dimColor size="footnote">Pinned</Text>
                  {kept.pinned.length === 0 && <Text dimColor>Nothing pinned yet.</Text>}
                  {kept.pinned.map(name => commandRow(name, true))}
                </Box>
                <Box flexDirection="column">
                  <Text dimColor size="footnote">Recent</Text>
                  {recentOf(kept).length === 0 && (
                    <Text dimColor>Commands you run show up here. Find one to try on All commands.</Text>
                  )}
                  {recentOf(kept).length > 0 && (
                    <Text dimColor size="footnote">Click Pin to keep one at the top. Click a name to put it in your message box.</Text>
                  )}
                  {recentOf(kept).map(name => commandRow(name, false))}
                </Box>
              </Box>
            )}
          </Box>
        )}
        {open === 'notes' && (
          <Box flexDirection="column" gap={1}>
            {lines('notes', noted)}
            {adder('notes', 'Write a note')}
          </Box>
        )}
        {open === 'mods' && (
          <Box flexDirection="column" gap={1}>
            <Box flexDirection="row" gap={2} alignItems="center">
              {PAGES.map(([name, label]) => (
                <Button key={`page-${name}`} plain dimColor={shownPage !== name} onPress={() => update($, page, () => name)}>
                  {label}
                </Button>
              ))}
            </Box>
            {divider}
            {shownPage === 'look' && (
              <Box flexDirection="column" gap={1}>
                <Box flexDirection="row" flexWrap="wrap" gap={1}>
                  {BACKGROUNDS.map(name => (
                    <Button
                      key={`background-${name}`}
                      variant={now.background === name ? 'primary' : 'secondary'}
                      onPress={() => changeLook($, held => ({ ...held, background: held.background === name ? 'none' : name }))}
                    >
                      {titled(name)}
                    </Button>
                  ))}
                  {picture !== null && (
                    <Button
                      key="background-mine"
                      variant={now.background === 'mine' ? 'primary' : 'secondary'}
                      onPress={() => changeLook($, held => ({ ...held, background: held.background === 'mine' ? 'none' : 'mine' }))}
                    >
                      {picture.name}
                    </Button>
                  )}
                </Box>
                {picture !== null && now.background === 'mine' && (
                  <Box flexDirection="row" gap={1} alignItems="center">
                    <Text size="footnote">Your picture:</Text>
                    {(
                      [
                        ['fill', 'Fill the window'],
                        ['out', 'Zoom out'],
                        ['far', 'Zoom out more'],
                      ] as const
                    ).map(([zoom, label]) => (
                      <Button
                        key={`zoom-${zoom}`}
                        variant={now.zoom === zoom ? 'primary' : 'secondary'}
                        onPress={() => changeLook($, held => ({ ...held, zoom }))}
                      >
                        {label}
                      </Button>
                    ))}
                  </Box>
                )}
                <Box flexDirection="row" gap={1} alignItems="center">
                  <Button key="picture-choose" onPress={() => void pickBackground($)}>
                    {picture === null ? 'Choose a picture…' : 'Choose a new picture…'}
                  </Button>
                  <Box flexGrow={1} flexShrink={1}>
                    <Text dimColor size="footnote">
                      {making !== '' ? making : 'Claude turns it into pixel art with its own sounds and animations.'}
                    </Text>
                  </Box>
                </Box>
                {rowsOf(switches.filter(one => one.id === 'weather' || one.id === 'blur'))}
                {now.weather && (
                  <Box flexDirection="row" gap={1} alignItems="center">
                    <Box flexGrow={1} flexShrink={1}>
                      <Input
                        key={`place-${now.place}`}
                        placeholder={now.place === '' ? 'City, like Portland' : `Weather: ${now.place}`}
                        submitLabel="set"
                        onSubmit={async value => {
                          await changeLook($, held => ({ ...held, place: value.trim().slice(0, 80) }))
                          await checkWeather($)
                        }}
                      />
                    </Box>
                    {now.place !== '' && (
                      <Button
                        key="place-clear"
                        plain
                        dimColor
                        onPress={async () => {
                          await changeLook($, held => ({ ...held, place: '' }))
                          await checkWeather($)
                        }}
                      >
                        Guess instead
                      </Button>
                    )}
                  </Box>
                )}
              </Box>
            )}
            {shownPage === 'sound' && (
              <Box flexDirection="column" gap={1}>
                <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
                  <Button key="flip-sound" dimColor={!now.sound} onPress={flip('sound')}>
                    {now.sound ? 'On' : 'Off'}
                  </Button>
                  {(Object.keys(VOLUMES) as Volume[]).map(level => (
                    <Button
                      key={`volume-${level}`}
                      variant={now.volume === level ? 'primary' : 'secondary'}
                      dimColor={!now.sound}
                      onPress={() => changeLook($, held => ({ ...held, sound: true, volume: level }))}
                    >
                      {titled(level)}
                    </Button>
                  ))}
                </Box>
                {heading(
                  !now.sound
                    ? 'Sound is off. Turn it on, then click the speaker icon near the top of the chat window.'
                    : now.background === 'none'
                      ? 'Pick a background on the Look page: each one has its own sound.'
                      : soundStatus === 'ready' || soundStatus === ''
                        ? 'Ready. Click the speaker icon near the top of the chat window to hear it (a line through it means off).'
                        : soundStatus,
                )}
                {rowsOf(chat.filter(one => one.id === 'done'))}
              </Box>
            )}
            {shownPage === 'chat' && (
              <Box flexDirection="column" gap={1}>
                {themePicker}
                {heading(themeNote)}
                {bubbleStatus !== '' && bubbleStatus !== 'Bubbles: on' && heading(bubbleStatus)}
                {rowsOf(chat.filter(one => one.id !== 'done'))}
              </Box>
            )}
            {shownPage === 'eyes' && (
              <Box flexDirection="column" gap={1}>
                {heading('Tint behind the chat: more is easier to read on, None shows your background as it is.')}
                <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
                  {TINT_NAMES.map(([tint, label]) => (
                    <Button key={`eyes-tint-${tint}`} variant={now.tint === tint ? 'primary' : 'secondary'} onPress={() => changeLook($, held => ({ ...held, tint }))}>
                      {label}
                    </Button>
                  ))}
                </Box>
                {heading('Background motion')}
                <Box flexDirection="row" gap={1} alignItems="center">
                  {(
                    [
                      ['vivid', 'Moving'],
                      ['calm', 'Still'],
                    ] as const
                  ).map(([calm, label]) => (
                    <Button key={`eyes-calm-${calm}`} variant={(now.calm === 'calm') === (calm === 'calm') ? 'primary' : 'secondary'} onPress={() => changeLook($, held => ({ ...held, calm }))}>
                      {label}
                    </Button>
                  ))}
                </Box>
                {heading('Text size in the chat')}
                <Box flexDirection="row" gap={1} alignItems="center">
                  {(
                    [
                      ['normal', 'Normal'],
                      ['larger', 'Larger'],
                      ['largest', 'Largest'],
                    ] as const
                  ).map(([size, label]) => (
                    <Button key={`eyes-text-${size}`} variant={now.textSize === size ? 'primary' : 'secondary'} onPress={() => changeLook($, held => ({ ...held, textSize: size }))}>
                      {label}
                    </Button>
                  ))}
                </Box>
              </Box>
            )}
            {shownPage === 'tabs' && rowsOf(switches.filter(one => one.id !== 'weather' && one.id !== 'blur'))}
            {isWaiting && (
              <Box flexDirection="row" justifyContent="space-between" alignItems="center">
                <Text dimColor size="footnote">
                  Saved for new chats.
                </Text>
                <Button key="apply" variant="primary" onPress={() => offerReload($)}>
                  Apply to this chat
                </Button>
              </Box>
            )}
          </Box>
        )}
        {open !== 'none' && divider}
        {(
        <Box flexDirection="row" gap={2} alignItems="center" height={open === 'none' ? 1 : undefined}>
          {tabs
            .filter(([, , isOn]) => isOn)
            .map(([name, label]) => (
              <Box key={`tab-box-${name}`} flexShrink={0}>
                <Button key={`tab-${name}`} plain dimColor={open !== name} onPress={() => press($, name)}>
                  {label}
                </Button>
              </Box>
            ))}
          <Box flexGrow={1} />
          {coming !== undefined && open === 'none' && (
            <Box key="next-event" flexShrink={1}>
              <Text size="footnote" wrap="truncate-end" dimColor={!coming.isSoon} bold={coming.isSoon}>
                {coming.text}
              </Text>
            </Box>
          )}
          <Button
            key="hide"
            plain
            label="Hide the bar"
            onPress={async () => {
              await close($)
              await changeLook($, held => ({ ...held, hidden: true }))
            }}
          >
            {art !== undefined && now.buddy ? (
              <art.Svg source={buddy(e.props.isWorking)} alt="Claude: click to hide the bar" width={BUDDY_SIZE.width * 0.4} height={BUDDY_SIZE.height * 0.4} />
            ) : (
              '–'
            )}
          </Button>
        </Box>
        )}
        </Box>
      </Box>
    )
  })
}
