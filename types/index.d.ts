export type Mod = { id: string; name: string; about: string; isOn: boolean }
export type Todo = { id: number; text: string; isDone: boolean; due?: string }
export type Note = { id: number; text: string }
export type Sky = { fall: string; clouds: number; night: boolean; fog?: boolean; snow?: boolean }
// The Chat page's theme: Match Claude, a light or dark mode, or a color.
export type Theme = 'auto' | 'light' | 'dark' | 'orange' | 'red' | 'pink' | 'purple' | 'blue' | 'green'
// Eyes: how solid the tinted glass behind the chat is (hooks/register.tsx TINTS).
export type Tint = 'none' | 'faint' | 'light' | 'normal' | 'strong' | 'full'
export type Look = {
  background: string; blur: boolean; buddy: boolean; retro: boolean; todo: boolean; weather: boolean; place: string; sky: Sky | null
  today: boolean; prompts: boolean; notes: boolean; commands: boolean; hidden: boolean; sound: boolean; volume: 'quiet' | 'medium' | 'loud'; done: boolean
  theme: Theme; glow: boolean; answerBar: boolean; readAnswer: boolean; zoom: 'fill' | 'out' | 'far'
  calm: 'vivid' | 'soft' | 'calm'; tint: Tint; textSize: 'normal' | 'larger' | 'largest'
}
export type Slot = 'one' | 'two' | 'three'
// What the person calls each of their three, with a short hint for its box.
export type SlotSetup = { name: string; emoji: string; hint: string }
export type Step = { text: string; isDone: boolean }
export type DayPlan = { steps: Partial<Record<Slot, Step>>; anchor?: boolean }
export type Nag = 'off' | 'gentle' | 'nagbot'
// Today's three (hooks/plan.ts). wake is minutes after midnight. greeted,
// nagged and reminded are the last day each nudge was said.
export type Plan = { nag: Nag; anchor: string; wake?: number; slots?: SlotSetup[]; reward?: string; days: Record<string, DayPlan>; greeted?: string; nagged?: string; reminded?: string }
export type Tab = 'none' | 'today' | 'todo' | 'prompts' | 'notes' | 'commands' | 'mods'

declare module 'claude-code' {
  interface PluginState {
    'cozy-claude': {
      mods: Shaped<Mod[]>
      waiting: boolean
      todos: Shaped<Todo[]>
      added: number
      tab: Tab
      look: Shaped<Look>
      beat: number
      newest: string
      weatherNote: string
      notes: Shaped<Note[]>
      prompts: Shaped<Note[]>
      commands: Shaped<{ pinned: string[]; recent: string[] }>
      commandAbout: Shaped<{ name: string; description: string; source: string }[]>
      commandPage: 'all' | 'mine'
      commandPicked: string
      noteField: number
      answersBeat: number
      floating: number
      stripShown: boolean
      page: 'look' | 'sound' | 'chat' | 'eyes' | 'tabs'
      day: Shaped<{ access: 'ok' | 'denied' | 'none' | 'unknown'; events: { title: string; start: number; end: number; allDay: boolean; calendar: string; calendarId?: string }[]; calendars?: { id: string; name: string; account: string }[] }>
      minuteBeat: number
      calendarLinks: Shaped<string[]>
      calendarNote: string
      hiddenCalendars: Shaped<string[]>
      calendarsOpen: boolean
      lightMode: boolean
      pictureBeat: number
      pictureNote: string
      plan: Shaped<Plan>
      planField: number
      planDay: 'today' | 'tomorrow'
      planSettings: boolean
    }
  }
}
