// Due dates typed into a task: "essay friday", "quiz tomorrow", "lab 1/15", "test jan 15".
// Dates are plain 'YYYY-MM-DD' strings in the Mac's own time zone.

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const SHORT_DAYS: Record<string, number> = { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 }
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const pad = (n: number) => String(n).padStart(2, '0')
export const dayOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
const at = (day: string) => {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number)

  return new Date(y, m - 1, d)
}
const plus = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
const daysBetween = (from: string, to: string) => Math.round((at(to).getTime() - at(from).getTime()) / 86400000)

const LEAD = String.raw`(?:\s+(?:due|by|on|for))?`
const MONTH_WORD = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`

// The date it names, and the task's words without it. No date: due is undefined.
export function dueOf(text: string, now: Date): { text: string; due?: string } {
  const today = plus(now, 0)
  const rules: [RegExp, (m: RegExpMatchArray) => Date | undefined][] = [
    [new RegExp(String.raw`${LEAD}\s+(today|tonight)\b`, 'i'), () => today],
    [new RegExp(String.raw`${LEAD}\s+(tomorrow|tmrw|tmr)\b`, 'i'), () => plus(today, 1)],
    [
      new RegExp(String.raw`${LEAD}\s+(next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|mon|tues?|wed|thur?s?|fri)\b`, 'i'),
      m => {
        const word = (m[2] ?? '').toLowerCase()
        const want = DAYS.includes(word) ? DAYS.indexOf(word) : (SHORT_DAYS[word] ?? 0)
        let ahead = (want - today.getDay() + 7) % 7

        if (ahead === 0 || m[1] !== undefined) {
          ahead += 7
        }

        return plus(today, ahead)
      },
    ],
    [
      new RegExp(String.raw`${LEAD}\s+(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\b`, 'i'),
      m => dateFrom(today, Number(m[1]) - 1, Number(m[2]), m[3]),
    ],
    [
      new RegExp(String.raw`${LEAD}\s+${MONTH_WORD}\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b`, 'i'),
      m => dateFrom(today, MONTHS.indexOf((m[1] ?? '').slice(0, 3).toLowerCase()), Number(m[2])),
    ],
  ]

  for (const [rule, make] of rules) {
    const found = ` ${text}`.match(rule)
    const date = found === null ? undefined : make(found)

    if (found !== null && date !== undefined) {
      const words = ` ${text}`.replace(found[0], ' ').replace(/\s+/g, ' ').trim()

      return { text: words === '' ? text.trim() : words, due: dayOf(date) }
    }
  }

  return { text: text.trim() }
}

// A date with no year is the next one to come, never one long past.
function dateFrom(today: Date, month: number, day: number, year?: string) {
  if (month < 0 || month > 11 || day < 1 || day > 31) {
    return undefined
  }
  if (year !== undefined) {
    const full = Number(year) < 100 ? 2000 + Number(year) : Number(year)

    return new Date(full, month, day)
  }
  const date = new Date(today.getFullYear(), month, day)

  return daysBetween(dayOf(today), dayOf(date)) < -30 ? new Date(today.getFullYear() + 1, month, day) : date
}

// "Today", "Tomorrow", "Fri", "Jan 15", or "Overdue · Mon".
export function dueLabel(due: string, now: Date) {
  const left = daysBetween(dayOf(now), due)
  const date = at(due)
  const name = left >= -6 && left <= 6 ? DAYS[date.getDay()]!.slice(0, 1).toUpperCase() + DAYS[date.getDay()]!.slice(1, 3) : `${MONTH_NAMES[date.getMonth()]!.slice(0, 3)} ${date.getDate()}`

  if (left < 0) {
    return { label: left === -1 ? 'Overdue · yesterday' : `Overdue · ${name}`, isLate: true, isSoon: false }
  }
  if (left === 0) {
    return { label: 'Today', isLate: false, isSoon: true }
  }
  if (left === 1) {
    return { label: 'Tomorrow', isLate: false, isSoon: true }
  }

  return { label: name, isLate: false, isSoon: false }
}
