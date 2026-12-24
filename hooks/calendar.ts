// The Today tab: your Mac's calendar, read by the Mac's own calendar system
// (EventKit) through osascript, so every calendar the Calendar app shows is
// there, school and Google ones included, and repeating events like weekly
// classes come out as each day's own. Nothing is sent anywhere or saved: the
// events live in memory while Claude is open.

export type CalendarEvent = { title: string; start: number; end: number; allDay: boolean; calendar: string; calendarId?: string }
// One of the Mac's calendars, for the list you pick from: its name and the
// account it belongs to (iCloud, Google...), since two can share a name.
export type MacCalendar = { id: string; name: string; account: string }
// ok: read; denied: the Mac said no; none: no Mac calendar here (Windows).
// calendars: every Mac calendar, shown or not; empty off a Mac.
export type Day = { access: 'ok' | 'denied' | 'none' | 'unknown'; events: CalendarEvent[]; calendars?: MacCalendar[] }

// From the start of today to the morning after tomorrow, so "Tomorrow" shows too.
// The first time, the Mac asks you to let Claude see your calendar: the script
// waits up to a minute for your answer.
export const CALENDAR_SCRIPT = `
ObjC.import('EventKit')
ObjC.import('Foundation')
function run() {
  const store = $.EKEventStore.alloc.init
  const status = () => Number($.EKEventStore.authorizationStatusForEntityType(0))
  if (status() === 0) {
    store.requestFullAccessToEventsWithCompletion(() => {})
    const until = $.NSDate.dateWithTimeIntervalSinceNow(60)
    while (status() === 0 && $.NSDate.date.compare(until) < 0) {
      $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.25))
    }
  }
  if (status() !== 3) return JSON.stringify({ access: 'denied', events: [] })
  const start = $.NSCalendar.currentCalendar.startOfDayForDate($.NSDate.date)
  const end = start.dateByAddingTimeInterval(48 * 3600)
  const all = store.calendarsForEntityType(0)
  const calendars = []
  for (let i = 0; i < all.count; i++) {
    const c = all.objectAtIndex(i)
    calendars.push({ id: ObjC.unwrap(c.calendarIdentifier) || '', name: ObjC.unwrap(c.title) || '', account: ObjC.unwrap(c.source.title) || '' })
  }
  const found = store.eventsMatchingPredicate(store.predicateForEventsWithStartDateEndDateCalendars(start, end, all))
  const events = []
  for (let i = 0; i < found.count; i++) {
    const e = found.objectAtIndex(i)
    events.push({
      title: ObjC.unwrap(e.title) || 'Busy',
      start: e.startDate.timeIntervalSince1970 * 1000,
      end: e.endDate.timeIntervalSince1970 * 1000,
      allDay: String(e.allDay) === 'true' || Number(e.allDay) === 1,
      calendar: ObjC.unwrap(e.calendar.title) || '',
      calendarId: ObjC.unwrap(e.calendar.calendarIdentifier) || '',
    })
  }
  return JSON.stringify({ access: 'ok', events, calendars })
}
`

// The script's answer, checked: whatever it is, the tab gets a Day.
export function dayFrom(stdout: string): Day {
  let held: any

  try {
    held = JSON.parse(stdout.trim())
  } catch {
    return { access: 'unknown', events: [] }
  }
  if (held?.access === 'denied') {
    return { access: 'denied', events: [] }
  }
  const events: CalendarEvent[] = (Array.isArray(held?.events) ? held.events : [])
    .filter((one: any) => typeof one?.title === 'string' && Number.isFinite(one.start) && Number.isFinite(one.end))
    .map((one: any) => ({
      title: one.title.slice(0, 80),
      start: one.start,
      end: Math.max(one.start, one.end),
      allDay: one.allDay === true,
      calendar: typeof one.calendar === 'string' ? one.calendar.slice(0, 40) : '',
      ...(typeof one.calendarId === 'string' && one.calendarId !== '' ? { calendarId: one.calendarId.slice(0, 100) } : {}),
    }))
    .sort((a: CalendarEvent, b: CalendarEvent) => a.start - b.start)
    .slice(0, 60)
  const calendars: MacCalendar[] = (Array.isArray(held?.calendars) ? held.calendars : [])
    .filter((one: any) => typeof one?.id === 'string' && one.id !== '' && typeof one.name === 'string')
    .map((one: any) => ({ id: one.id.slice(0, 100), name: one.name.slice(0, 40), account: typeof one.account === 'string' ? one.account.slice(0, 40) : '' }))
    .slice(0, 40)

  return { access: held?.access === 'ok' ? 'ok' : 'unknown', events, calendars }
}

const MINUTE = 60000

// "in 25 min", "in 1 h 10 min", or "now" while it is on.
export function untilLabel(event: CalendarEvent, now: number) {
  if (event.start <= now) {
    return 'now'
  }
  const minutes = Math.ceil((event.start - now) / MINUTE)

  if (minutes < 60) {
    return `in ${minutes} min`
  }
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60]

  return rest === 0 ? `in ${hours} h` : `in ${hours} h ${rest} min`
}

// The next timed event still to come or under way today, for the closed bar:
// "Biology in 25 min", with isSoon in the last 10 minutes and while it is on.
export function nextUp(day: Day, now: number): { text: string; isSoon: boolean } | undefined {
  const tonight = new Date(now)
  tonight.setHours(24, 0, 0, 0)
  const next = day.events.find(one => !one.allDay && one.end > now && one.start < tonight.getTime())

  if (next === undefined) {
    return undefined
  }
  const when = untilLabel(next, now)
  const title = next.title.length > 24 ? `${next.title.slice(0, 23)}…` : next.title

  return { text: when === 'now' ? `${title} now` : `${title} ${when}`, isSoon: next.start - now <= 10 * MINUTE }
}

// 9:05 AM
export const clockOf = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

// Today's events, then tomorrow's, each split at midnight.
export function daysOf(day: Day, now: number) {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const tomorrow = start.getTime() + 24 * 60 * MINUTE
  const after = tomorrow + 24 * 60 * MINUTE

  return {
    today: day.events.filter(one => one.start < tomorrow && one.end > start.getTime()),
    tomorrow: day.events.filter(one => one.start >= tomorrow && one.start < after),
  }
}

// ---- Calendar links (iCal), for any computer ----
// Google, Outlook and iCloud each give a private link to a calendar in iCal
// form: a text file of events. Repeating events (a class every Monday and
// Wednesday) are one event with a rule, so they are worked out here, in the
// calendar's own time zone, for the days the Today tab shows.

type Prop = { name: string; params: Record<string, string>; value: string }
type Moment = { y: number; m: number; d: number; h: number; mi: number; s: number; zone: string | 'utc' | 'floating'; isDate: boolean }

// Outlook writes Windows time zone names: the common ones, as Intl knows them.
const WINDOWS_ZONES: Record<string, string> = {
  'Pacific Standard Time': 'America/Los_Angeles',
  'Mountain Standard Time': 'America/Denver',
  'US Mountain Standard Time': 'America/Phoenix',
  'Central Standard Time': 'America/Chicago',
  'Eastern Standard Time': 'America/New_York',
  'Alaskan Standard Time': 'America/Anchorage',
  'Hawaiian Standard Time': 'Pacific/Honolulu',
  'Atlantic Standard Time': 'America/Halifax',
  'GMT Standard Time': 'Europe/London',
  'W. Europe Standard Time': 'Europe/Berlin',
  'Romance Standard Time': 'Europe/Paris',
  'Central European Standard Time': 'Europe/Warsaw',
  'China Standard Time': 'Asia/Shanghai',
  'Tokyo Standard Time': 'Asia/Tokyo',
  'India Standard Time': 'Asia/Kolkata',
  'AUS Eastern Standard Time': 'Australia/Sydney',
  UTC: 'UTC',
}

// Long lines are folded onto several, each continuation starting with a space.
function propsOf(text: string): Prop[] {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n')
    .filter(line => line.includes(':'))
    .map(line => {
      // The value starts at the first colon outside quotes.
      let at = -1
      let quoted = false

      for (let i = 0; i < line.length; i++) {
        if (line[i] === '"') quoted = !quoted
        if (line[i] === ':' && !quoted) {
          at = i
          break
        }
      }
      const [head, value] = [line.slice(0, at), line.slice(at + 1)]
      const [name, ...rest] = head.split(';')
      const params: Record<string, string> = {}

      for (const one of rest) {
        const eq = one.indexOf('=')

        if (eq > 0) params[one.slice(0, eq).toUpperCase()] = one.slice(eq + 1).replace(/^"|"$/g, '')
      }

      return { name: (name ?? '').toUpperCase(), params, value }
    })
}

const unescape = (text: string) => text.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim()

function momentOf(prop: Prop): Moment | undefined {
  const found = prop.value.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/)

  if (found === null) {
    return undefined
  }
  const [, y, m, d, h, mi, s, z] = found
  const isDate = h === undefined
  const tzid = prop.params.TZID
  const zone = isDate ? 'floating' : z === 'Z' ? 'utc' : tzid !== undefined ? (WINDOWS_ZONES[tzid] ?? tzid) : 'floating'

  return { y: Number(y), m: Number(m), d: Number(d), h: Number(h ?? 0), mi: Number(mi ?? 0), s: Number(s ?? 0), zone, isDate }
}

// How far a time zone is ahead of UTC at an instant, in ms; 0 for one Intl doesn't know.
function offsetOf(at: number, zone: string) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(at))
    const part = (type: string) => Number(parts.find(one => one.type === type)?.value ?? 0)

    return Date.UTC(part('year'), part('month') - 1, part('day'), part('hour') % 24, part('minute'), part('second')) - Math.floor(at / 1000) * 1000
  } catch {
    return 0
  }
}

// A wall-clock time in a zone, as an instant. Floating times are this computer's own.
function instantOf(t: Omit<Moment, 'isDate'>): number {
  if (t.zone === 'utc') {
    return Date.UTC(t.y, t.m - 1, t.d, t.h, t.mi, t.s)
  }
  if (t.zone === 'floating') {
    return new Date(t.y, t.m - 1, t.d, t.h, t.mi, t.s).getTime()
  }
  const wall = Date.UTC(t.y, t.m - 1, t.d, t.h, t.mi, t.s)
  const first = wall - offsetOf(wall, t.zone)

  return wall - offsetOf(first, t.zone)
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

// The dates a rule gives, as wall-clock days from the event's first one, up to `until`.
function* datesOf(first: Moment, rule: Record<string, string>, until: number) {
  const step = Math.max(1, Number(rule.INTERVAL) || 1)
  const count = Number(rule.COUNT) || Infinity
  const end = rule.UNTIL !== undefined ? momentOf({ name: 'UNTIL', params: {}, value: rule.UNTIL }) : undefined
  const last = end === undefined ? Infinity : instantOf({ ...end, ...(end.isDate ? { h: 23, mi: 59, s: 59, zone: first.zone } : {}) })
  const byDay = (rule.BYDAY ?? '').split(',').map(one => DAYS.indexOf(one.trim().slice(-2))).filter(one => one >= 0)
  const day0 = Date.UTC(first.y, first.m - 1, first.d)
  let made = 0

  for (let n = 0; n < 4000 && made < count; n++) {
    let days: number[] = []

    if (rule.FREQ === 'DAILY') {
      days = [day0 + n * step * 86400000]
    } else if (rule.FREQ === 'WEEKLY') {
      const weekStart = day0 - new Date(day0).getUTCDay() * 86400000 + n * step * 7 * 86400000
      days = (byDay.length > 0 ? byDay : [new Date(day0).getUTCDay()]).sort((a, b) => a - b).map(wd => weekStart + wd * 86400000).filter(one => one >= day0)
    } else if (rule.FREQ === 'MONTHLY') {
      const date = new Date(Date.UTC(first.y, first.m - 1 + n * step, first.d))
      days = date.getUTCDate() === first.d ? [date.getTime()] : []
    } else if (rule.FREQ === 'YEARLY') {
      const date = new Date(Date.UTC(first.y + n * step, first.m - 1, first.d))
      days = date.getUTCDate() === first.d ? [date.getTime()] : []
    } else {
      return
    }
    for (const day of days) {
      const date = new Date(day)
      const moment = { ...first, y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() }
      const at = instantOf(moment)

      if (at > last || at > until || made >= count) {
        return
      }
      made++
      yield { moment, at }
    }
  }
}

// The events of one calendar link that fall between `from` and `to`.
export function eventsFromIcs(text: string, from: number, to: number, calendar: string): CalendarEvent[] {
  const props = propsOf(text)
  const name = unescape(props.find(one => one.name === 'X-WR-CALNAME')?.value ?? '') || calendar
  type Raw = { uid: string; title: string; start?: Moment; end?: Moment; rule?: Record<string, string>; skip: Set<number>; recurrenceId?: number; cancelled: boolean }
  const raws: Raw[] = []
  let now: Raw | undefined

  for (const prop of props) {
    if (prop.name === 'BEGIN' && prop.value.trim().toUpperCase() === 'VEVENT') {
      now = { uid: '', title: 'Busy', skip: new Set(), cancelled: false }
    } else if (prop.name === 'END' && prop.value.trim().toUpperCase() === 'VEVENT') {
      if (now !== undefined) raws.push(now)
      now = undefined
    } else if (now !== undefined) {
      if (prop.name === 'UID') now.uid = prop.value.trim()
      if (prop.name === 'SUMMARY') now.title = unescape(prop.value) || 'Busy'
      if (prop.name === 'DTSTART') now.start = momentOf(prop)
      if (prop.name === 'DTEND') now.end = momentOf(prop)
      if (prop.name === 'STATUS' && prop.value.trim().toUpperCase() === 'CANCELLED') now.cancelled = true
      if (prop.name === 'RRULE') now.rule = Object.fromEntries(prop.value.split(';').map(one => one.split('=') as [string, string]).map(([k, v]) => [k.toUpperCase(), v ?? '']))
      if (prop.name === 'EXDATE') {
        for (const one of prop.value.split(',')) {
          const moment = momentOf({ ...prop, value: one })
          if (moment !== undefined) now.skip.add(instantOf(moment))
        }
      }
      if (prop.name === 'RECURRENCE-ID') {
        const moment = momentOf(prop)
        if (moment !== undefined) now.recurrenceId = instantOf(moment)
      }
    }
  }
  // Changed or cancelled single days of a repeating event, by its id and day.
  const moved = new Map<string, Raw>()
  raws.filter(one => one.recurrenceId !== undefined).forEach(one => moved.set(`${one.uid}@${one.recurrenceId}`, one))
  const out: CalendarEvent[] = []
  const add = (raw: Raw, start: Moment, at: number) => {
    const allDay = start.isDate
    const firstAt = instantOf(raw.start!)
    const length = raw.end !== undefined ? instantOf(raw.end) - firstAt : allDay ? 86400000 : 0
    const end = at + Math.max(0, length)

    if (!raw.cancelled && end > from && at < to) {
      out.push({ title: raw.title.slice(0, 80), start: at, end: Math.max(end, at), allDay, calendar: name.slice(0, 40) })
    }
  }

  for (const raw of raws) {
    if (raw.start === undefined || raw.recurrenceId !== undefined) {
      continue
    }
    if (raw.rule === undefined) {
      add(raw, raw.start, instantOf(raw.start))
      continue
    }
    for (const { moment, at } of datesOf(raw.start, raw.rule, to)) {
      if (raw.skip.has(at)) continue
      const change = moved.get(`${raw.uid}@${at}`)

      if (change?.start !== undefined) {
        add(change, change.start, instantOf(change.start))
      } else if (change === undefined) {
        add(raw, moment, at)
      }
    }
  }

  return out
}

// A link as pasted: webcal:// is the same address over https.
export function linkOf(typed: string): string | undefined {
  const link = typed.trim().replace(/^webcals?:\/\//i, 'https://')

  return /^https:\/\/[^\s/]+\.[^\s/]+\/\S+$/i.test(link) && link.length <= 2000 ? link : undefined
}

// How a link shows in the list: its site and the last few letters, never all of it.
export const linkLabel = (link: string) => {
  const host = link.replace(/^https:\/\//, '').split('/')[0] ?? ''

  return `${host} …${link.slice(-6)}`
}
