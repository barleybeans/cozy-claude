export type Mod = { id: string; name: string; about: string; isOn: boolean }
export type Todo = { id: number; text: string; isDone: boolean; due?: string }
export type Note = { id: number; text: string }
export type Sky = { fall: string; clouds: number; night: boolean; fog?: boolean; snow?: boolean }
export type Look = {
  background: string; blur: boolean; buddy: boolean; retro: boolean; todo: boolean; weather: boolean; place: string; sky: Sky | null
  today: boolean; prompts: boolean; notes: boolean; commands: boolean; hidden: boolean; sound: boolean; volume: 'quiet' | 'medium' | 'loud'; done: boolean
  bubble: string; answerBar: boolean; readAnswer: boolean; zoom: 'fill' | 'out' | 'far'
  calm: 'vivid' | 'soft' | 'calm'; textSize: 'normal' | 'larger' | 'largest'
}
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
    }
  }
}
