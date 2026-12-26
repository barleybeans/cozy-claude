import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { buddy } from './buddy.ts'
import { SCENES } from './scenes.ts'
import { STRIPS } from './strips.ts'
import { dress, fingerprint, inOrder, outlineOf, paleOf, shadeOf, skyFor, spoken, stepped } from './register.tsx'
import { dayOf, dueLabel, dueOf } from './dates.ts'
import { ambienceFor, mixFor } from './sounds.ts'
import { pin, recentOf, unpin, used } from './commands.ts'
import { dayFrom, eventsFromIcs, linkLabel, linkOf, untilLabel } from './calendar.ts'
import { drawPicture, flatten, fromBase64, isPictureAsk, namedPicture, readBmp, seenFrom, zoomed } from './picture.ts'
import { buddyFrame, peekFrame } from './pixels.ts'
import { boxOf } from './tabs-client.tsx'

const BAR = {
  plugin: 'cozy-claude',
  component: 'AbovePrompt',
  requestId: 'band',
  surface: 'desktop',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 30,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as any

const world = (on: On, start?: string, isStuck = false) => {
  const file = { text: start, version: start === undefined ? 0 : 1 }
  const look: { text?: string } = {}
  // Notes and saved prompts, by file name.
  const extra: Record<string, { text?: string; version: number }> = {
    'cozy-claude-notes.json': { version: 0 },
    'cozy-claude-prompts.json': { version: 0 },
    'cozy-claude-picture.json': { version: 0 },
    'cozy-claude-commands.json': { version: 0 },
    'cozy-claude-calendars.json': { version: 0 },
    'cozy-claude-hidden-calendars.json': { version: 0 },
  }
  const extraOf = (path: string) => extra[path.split('/').at(-1) ?? '']
  const store: Record<string, unknown> = {}
  const played: string[] = []
  const spoke: string[] = []
  on('store.get', (_, e: any) => ({ value: store[e.key] }) as any)
  on('store.set', (_, e: any) => {
    store[e.key] = e.value
    return { value: undefined } as any
  })
  on('audio.play', (_, e: any) => {
    played.push(e.clip?.asset ?? e.asset ?? JSON.stringify(e))
    return { value: undefined } as any
  })
  on('audio.speak', (_, e: any) => {
    spoke.push(e.text)
    return { value: { synthesizer: 'say' } } as any
  })
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }) as any)
  const enabled: Record<string, boolean> = {
    'always-snow@skills-dir': true,
    'cozy-claude@cozy-claude': true,
    'cc-plugin-verbs@builtin': true,
  }
  const filled: string[] = []
  mock.env(on, { HOME: '/home/me' })
  const themes: any[] = []
  const clock = mock.clock(on, { now: 10000 })
  // Pictures the computer's own tools made, as base64 by file name, and the
  // Open window's answer: the picked file, or '' when closed without a pick.
  const pictures: Record<string, string> = {}
  const chooser = { picked: '', pixels: '', ran: [] as string[] }
  // What the Mac's calendar script answers (calendar.ts).
  const calendar = { stdout: '{"access":"ok","events":[]}', isMac: true, ics: '' }
  const pictureOf = (path: string) => pictures[path.split('/').at(-1) ?? '']
  on('fs.exists', (_, e) => ({
    value: pictureOf(e.path) !== undefined || (extraOf(e.path) ?? (e.path.endsWith('cozy-claude.json') ? look : file)).text !== undefined,
  }))
  on('fs.read', (_, e) => ({
    value: pictureOf(e.path) !== undefined ? ({ base64: pictureOf(e.path) } as any) : extraOf(e.path) !== undefined ? (extraOf(e.path)?.text ?? '') : e.path.endsWith('cozy-claude.json') ? (look.text ?? '') : e.path.endsWith('plugin.json') ? '{"description":"Gentle snow"}' : (file.text ?? ''),
  }))
  on('fs.stat', (_, e) => ({ value: { kind: 'file', size: 1, mtimeMs: 0, isLink: false, version: (extraOf(e.path) ?? file).version } }) as any)
  on('fs.write', (_, e) => {
    const other = extraOf(e.path)
    if (other !== undefined) {
      if (e.ifVersion !== undefined && e.ifVersion !== other.version) return { value: { isSet: false, version: other.version } }
      other.text = e.text
      other.version++
      return { value: { isSet: true, version: other.version } }
    }
    if (e.path.endsWith('cozy-claude.json')) {
      look.text = e.text
      return { value: undefined } as any
    }
    if (e.ifVersion !== file.version) return { value: { isSet: false, version: file.version } }
    file.text = e.text
    file.version++
    return { value: { isSet: true, version: file.version } }
  })
  on('process.hookEnv' as any, () => ({ value: { CLAUDE_PID: '7' } }) as any)
  on('process.run', (_, e: any) => {
    if (isStuck) return new Promise<any>(() => {})
    const [program, , verb, id] = e.argv
    if (program === '/usr/bin/osascript' && e.argv[1] === '-l') {
      if (!calendar.isMac) throw new Error('osascript: not found')
      return { value: { exitCode: 0, stdout: calendar.stdout, stderr: '' } } as any
    }
    if (program === '/usr/bin/osascript') {
      chooser.ran.push('open window')
      return { value: { exitCode: chooser.picked === '' ? 1 : 0, stdout: chooser.picked, stderr: '' } } as any
    }
    if (program === '/usr/bin/sips') {
      const out: string = e.argv.at(-1)
      chooser.ran.push(`${verb} from ${e.argv.at(-3)}`)
      pictures[out.split('/').at(-1) ?? ''] = out.endsWith('.bmp') ? chooser.pixels : 'AAAA'
      return { value: { exitCode: 0, stdout: '', stderr: '' } } as any
    }
    let stdout = ''
    if (program === 'ps') stdout = '/app/claude\n'
    else if (verb === 'list')
      stdout = JSON.stringify(Object.keys(enabled).map(id => ({ id, enabled: enabled[id], installPath: '/m' })))
    else enabled[id] = verb === 'enable'
    return { value: { exitCode: 0, stdout, stderr: '' } } as any
  })
  on('theme.set', (_, e: any) => {
    themes.push(e)
    return { value: { isDrawn: true, requestId: 't' } } as any
  })
  on('theme.clear', () => {
    themes.push('clear')
    return { value: { isDrawn: false, reason: 'cleared' } } as any
  })
  on('prompt.fill', (_, e: any) => {
    filled.push(e.text)
    return { isFilled: true } as any
  })
  const messages: any[] = []
  on('session.messages', () => ({ value: messages }) as any)
  const sky = { code: 63, isDay: 1, failing: false, asked: [] as string[], depth: 0, cloud: 100, rain: 1.2 }
  on('http.fetch', (_, e: any) => {
    if (e.url.startsWith('https://calendar.example.com/')) {
      return { value: { status: calendar.ics === '' ? 404 : 200, ok: calendar.ics !== '', headers: {}, text: calendar.ics } } as any
    }
    if (sky.failing) return { value: { status: 500, ok: false, headers: {}, text: '' } } as any
    if (e.url.includes('geocoding')) {
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ results: [
        { name: 'Portland', admin1: 'Maine', country_code: 'US', latitude: 43.66, longitude: -70.26 },
        { name: 'Portland', admin1: 'Oregon', country_code: 'US', latitude: 45.52, longitude: -122.68 },
      ] }) } } as any
    }
    sky.asked.push(e.url)
    const text = e.url.includes('geojs')
      ? JSON.stringify({ city: 'Denver', latitude: '39.7392', longitude: '-104.9903' })
      : JSON.stringify({ current: { time: '2026-12-23T12:45', weather_code: sky.code, is_day: sky.isDay, temperature_2m: 41.2, rain: sky.rain, showers: 0, snowfall: 0, cloud_cover: sky.cloud, snow_depth: sky.depth } })
    return { value: { status: 200, ok: true, headers: {}, text } } as any
  })
  on('ui.toast', () => ({ value: undefined }) as any)

  return { calendar, chooser, clock, sky, messages, themes, look, file, extra, store, played, spoke, enabled, filled, saved: () => JSON.parse(file.text ?? '[]') }
}

test('starts as two closed tabs, one open at a time', async ($, on) => {
  world(on)
  const ui = await $.ui.mount(BAR)
  expect(await ui.findAll({ type: 'Button' })).toHaveLength(7)
  await ui.press({ key: 'tab-todo' })
  expect((await ui.find({ type: 'Input' })) !== undefined).toBe(true)
  await ui.press({ key: 'tab-mods' })
  expect(await ui.find({ key: 'new-0' })).toBe(undefined)
  await ui.press({ key: 'tab-mods' })
  expect(await ui.findAll({ type: 'Button' })).toHaveLength(7)
  await ui.unmount()
})

test('tasks: add, check off, delete, clear', async ($, on) => {
  const { saved } = world(on)
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-todo' })
  await ui.input({ key: 'new-0', text: ' milk ' })
  await ui.input({ key: 'new-1', text: 'essay' })
  expect((await ui.find({ key: 'tab-todo' }))?.text).toBe('To-do')
  await ui.press({ key: 'check-1' })
  expect(saved()[0].isDone).toBe(true)
  await ui.press({ key: 'delete-2' })
  expect(saved().map((t: any) => t.text)).toEqual(['milk'])
  await ui.press({ key: 'clear' })
  expect(saved()).toEqual([])
  await ui.unmount()
})

test('mods: switch one off and on, and offer the reload', async ($, on) => {
  const { clock, enabled, filled } = world(on)
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-mods' })
  await clock.advance(10)
  await ui.press({ key: 'page-tabs' })
  await ui.press({ key: 'flip-always-snow@skills-dir' })
  await clock.advance(10)
  expect(enabled['always-snow@skills-dir']).toBe(false)
  expect((await ui.find({ key: 'flip-always-snow@skills-dir' }))?.text).toBe('Off')
  await ui.press({ key: 'apply' })
  expect(filled).toEqual(['/reload-plugins'])
  await ui.press({ key: 'flip-always-snow@skills-dir' })
  await clock.advance(10)
  expect(enabled['always-snow@skills-dir']).toBe(true)
  await ui.press({ key: 'flip-todo' })
  expect(await ui.find({ key: 'tab-todo' })).toBe(undefined)
  await ui.unmount()
})

test('a damaged list is never overwritten', async ($, on) => {
  const { file } = world(on, 'oops')
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-todo' })
  await ui.input({ key: 'new-0', text: 'milk' })
  expect(file.text).toBe('oops')
  await ui.unmount()
})

test('clicking elsewhere closes the open tab', async ($, on) => {
  const { clock } = world(on)
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-todo' })
  await ui.redraw({ ...BAR.props, isFocused: true })
  await clock.advance(5000)
  expect((await ui.find({ type: 'Input' })) !== undefined).toBe(true)
  await ui.redraw({ ...BAR.props, isFocused: false })
  await clock.advance(300)
  expect(await ui.find({ type: 'Input' })).toBe(undefined)
  expect(await ui.findAll({ type: 'Button' })).toHaveLength(7)
  await ui.unmount()
})

test('a click inside that drops focus for a moment keeps it open', async ($, on) => {
  const { clock } = world(on, '[{"id":1,"text":"milk","isDone":false}]')
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-todo' })
  await ui.redraw({ ...BAR.props, isFocused: true })
  await clock.advance(5000)
  await ui.input({ key: 'new-0', text: 'essay' })
  await ui.redraw({ ...BAR.props, isFocused: false })
  await clock.advance(300)
  expect((await ui.find({ type: 'Input' })) !== undefined).toBe(true)
  await ui.unmount()
})

test('starts even while the old to-do mod holds /todo', async ($, on) => {
  world(on)
  on('command.register', (_, e: any) => {
    if (e.name === 'todo') throw new Error('taken')
    return { value: { command: e.name } }
  })
  let isStarted = false
  on('session.start', (_, e) => {
    isStarted = true
    return { cwd: e.cwd }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(isStarted).toBe(true)
})

test('typing in the chat bar closes the open tab', async ($, on) => {
  world(on)
  on('prompt.edit', (_, e) => ({ text: e.text + e.inputText, cursor: 1 }))
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-todo' })
  await ($ as any).prompt.edit({ origin: { kind: 'person' }, text: '', cursor: 0, start: 0, end: 0, inputText: 'h' })
  expect(await ui.find({ type: 'Input' })).toBe(undefined)
  await ui.unmount()
})

test('every scene draws on the desktop', async ($, on) => {
  world(on)
  expect(Object.keys(SCENES)).toHaveLength(8)
  for (const scene of Object.keys(SCENES)) {
    expect((SCENES[scene] ?? '').length < 120000).toBe(true)
    const ui = await $.ui.mount({
      plugin: 'cozy-claude',
      component: 'Backdrop',
      requestId: scene,
      surface: 'desktop',
      props: { scene, plugin: 'cozy-claude', glass: false },
    })
    expect((await ui.find({ type: 'Svg' })) !== undefined).toBe(true)
    await ui.unmount()
  }
})

test('one background at a time, and pressing it again turns it off', async ($, on) => {
  const { themes, look } = world(on)
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-mods' })
  await ui.press({ key: 'background-fall' })
  expect(themes.at(-1).backdrop.scene).toBe('fall')
  expect(themes.at(-1).backdrop.glass.blur).toBe(0)
  await ui.press({ key: 'flip-blur' })
  expect(themes.at(-1).backdrop.glass.blur).toBe(10)
  await ui.press({ key: 'background-stars' })
  expect(themes.at(-1).backdrop.scene).toBe('stars')
  expect(themes.at(-1).overrideColorScheme).toBe('dark')
  await ui.press({ key: 'background-stars' })
  // No background: the speech bubbles stay, with no scene behind them.
  expect(themes.at(-1).backdrop).toBe(undefined)
  expect(JSON.parse(look.text ?? '').background).toBe('none')
  await ui.press({ key: 'page-tabs' })
  await ui.press({ key: 'flip-retro' })
  expect(themes.at(-1).style.Text.fontFamily).toEqual(['mono'])
  await ui.unmount()
})

const REPLY = 'Hello there, this is a reply that types itself out.'
const message = (requestId: string, text: string) =>
  ({
    plugin: 'cozy-claude',
    component: 'AssistantMessage',
    requestId,
    surface: 'desktop',
    props: { text, isFirstOfReply: true },
  }) as any

test('retro: a new reply types out and the cursor blinks at its end', async ($, on) => {
  const { clock, look } = world(on)
  look.text = '{"background":"none","buddy":false,"retro":true,"todo":true,"weather":false}'
  on('command.register', (_, e: any) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e: any) => ({ text: e.text }))
  const texts: string[] = []
  on('ui.render', { component: 'AssistantMessage' }, ($, e) => {
    texts.push(e.props.text)
    const { Text } = $.ui.resolve(e)
    return Text({ children: e.props.text })
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const old = await $.ui.mount(message('old', 'An old message.'))
  expect((await old.find({ type: 'Text' }))?.text).toBe('An old message.')

  await ($ as any).prompt.submit({ text: 'hi', origin: { kind: 'composer' } })
  const ui = await $.ui.mount(message('new', REPLY))
  const shown = async () => (await ui.find({ type: 'Text' }))?.text ?? ''
  await clock.advance(300)
  const early = await shown()
  expect(early.length < REPLY.length).toBe(true)
  expect(early.startsWith('Hello')).toBe(true)
  await clock.advance(4000)
  const ends = new Set<string>()
  for (let i = 0; i < 4; i++) {
    await clock.advance(600)
    ends.add(await shown())
  }
  expect([...ends].sort()).toEqual([REPLY, `${REPLY} █`].sort())
  await ui.unmount()
  await old.unmount()
})

test('retro: a reply already in the chat gets the blinking cursor, older ones do not', async ($, on) => {
  const { clock, look, messages } = world(on)
  look.text = '{"background":"none","buddy":false,"retro":true,"todo":true,"weather":false}'
  messages.push(
    { role: 'assistant', text: 'An old message.', toolUses: [] },
    { role: 'user', text: 'ok', toolUses: [] },
    { role: 'assistant', text: REPLY, toolUses: [] },
  )
  on('command.register', (_, e: any) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.render', { component: 'AssistantMessage' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return Text({ children: e.props.text })
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const old = await $.ui.mount(message('old', 'An old message.'))
  const ui = await $.ui.mount(message('last', REPLY))
  const ends = new Set<string>()
  for (let i = 0; i < 4; i++) {
    ends.add((await ui.find({ type: 'Text' }))?.text ?? '')
    await clock.advance(600)
  }
  expect([...ends].sort()).toEqual([REPLY, `${REPLY} █`].sort())
  expect((await old.find({ type: 'Text' }))?.text).toBe('An old message.')
  await ui.unmount()
  await old.unmount()
})

test('the buddy stands in the tab row, and its switch hides it', async ($, on) => {
  world(on)
  const ui = await $.ui.mount(BAR)
  expect((await ui.find({ type: 'Svg' })) !== undefined).toBe(true)
  await ui.press({ key: 'tab-mods' })
  await ui.press({ key: 'page-tabs' })
  await ui.press({ key: 'flip-buddy' })
  expect(await ui.find({ type: 'Svg' })).toBe(undefined)
  expect(buddy(true) === buddy(false)).toBe(false)
  await ui.unmount()
})

test('a slow mod list never holds up the click that opens the tab', async ($, on) => {
  const { clock } = world(on, undefined, true)
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-mods' })
  await clock.advance(10)
  expect((await ui.find({ key: 'background-fall' })) !== undefined).toBe(true)
  await ui.press({ key: 'tab-mods' })
  expect(await ui.find({ key: 'background-fall' })).toBe(undefined)
  await ui.unmount()
})

test('the New session page shows a strip of the background, small enough for the app', async ($, on) => {
  const { look } = world(on)
  on('command.register', (_, e: any) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const strips = async (ui: any) =>
    (await ui.findAll({ type: 'Svg' })).filter((one: any) => String(one.props.alt).includes('strip')).length
  expect(Object.keys(STRIPS)).toEqual(Object.keys(SCENES))
  for (const background of [...Object.keys(STRIPS), 'none']) {
    look.text = JSON.stringify({ background, buddy: true, retro: false, todo: true, weather: false })
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount({ ...BAR, requestId: 'above-prompt-draft' })
    expect(await strips(ui)).toBe(background === 'none' ? 0 : 1)
    expect(JSON.stringify(await ui.drawn()).length < 64000).toBe(true)
    await ui.unmount()
  }
  look.text = '{"background":"rain","weather":false}'
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const chat = await $.ui.mount(BAR)
  expect(await strips(chat)).toBe(0)
  await chat.unmount()
})

test('weather is painted onto the picked scene and never swaps it', async ($, on) => {
  const { clock, sky, look } = world(on)
  on('command.register', (_, e: any) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const held = () => JSON.parse(look.text ?? '{}')
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(10)
  expect(held().background).toBe('winter')
  expect(held().sky).toEqual({ fall: 'rain', clouds: 3, night: false, fog: false, snow: false })
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-mods' })
  expect(JSON.stringify(await ui.drawn()).includes('Rain, 41°F in Denver')).toBe(true)
  await ui.press({ key: 'background-fall' })
  expect([held().background, held().weather]).toEqual(['fall', true])
  sky.code = 0
  sky.isDay = 0
  sky.cloud = 0
  sky.rain = 0
  await clock.advance(30 * 60 * 1000)
  expect(held().background).toBe('fall')
  expect(held().sky).toEqual({ fall: 'none', clouds: 0, night: true, fog: false, snow: false })
  sky.failing = true
  await ui.press({ key: 'flip-weather' })
  await ui.press({ key: 'flip-weather' })
  expect(held().background).toBe('fall')
  expect(JSON.stringify(await ui.drawn()).includes('Could not check')).toBe(true)
  await ui.unmount()
  const at = { code: 3, isDay: true, month: 11, latitude: 47.7, snowDepth: 0, snowfall: 0, wet: 0, cloud: 100 }
  expect(skyFor(at)).toEqual({ fall: 'none', clouds: 3, night: false, fog: false, snow: false })
  expect(skyFor({ ...at, snowDepth: 0.3 }).snow).toBe(true)
  expect(skyFor({ ...at, code: 71, snowfall: 0.1 }).fall).toBe('flurries')
  expect(skyFor({ ...at, code: 0, cloud: 0, isDay: false })).toEqual({ fall: 'none', clouds: 0, night: true, fog: false, snow: false })
  expect(skyFor({ ...at, month: 6, code: 63, wet: 2 }).fall).toBe('rain')
  expect(skyFor({ ...at, code: 45 }).fog).toBe(true)
})

test('long lists still draw', async ($, on) => {
  world(on, JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ id: i + 1, text: `task ${i}`, isDone: false }))))
  on('command.register', (_, e: any) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-todo' })
  const drawn = JSON.stringify(await ui.drawn())
  expect([drawn.includes("task 0"), drawn.includes("task 19"), drawn.length > 0]).toEqual([true, true, true])
  await ui.unmount()
})

test('a typed city is used in place of the guess', async ($, on) => {
  const { clock, sky, look } = world(on)
  look.text = '{"background":"winter","weather":true}'
  on('command.register', (_, e: any) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(10)
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-mods' })
  await ui.input({ key: 'place-', text: 'Portland, OR' })
  expect(JSON.parse(look.text ?? '{}').place).toBe('Portland, OR')
  expect(sky.asked.at(-1)?.includes('latitude=45.5&longitude=-122.7')).toBe(true)
  expect(JSON.stringify(await ui.drawn()).includes('Rain, 41°F in Portland')).toBe(true)
  await ui.press({ key: 'place-clear' })
  expect(JSON.parse(look.text ?? '{}').place).toBe('')
  expect(sky.asked.at(-2)?.includes('geojs')).toBe(true)
  await ui.unmount()
})

test('live weather dresses every scene and strip within the size limits', async () => {
  for (const fall of ['none', 'drizzle', 'rain', 'downpour', 'flurries', 'snow', 'blizzard']) {
    for (const name of Object.keys(SCENES)) {
      for (const night of [true, false]) {
        const sky = { fall, clouds: 3, night, fog: true, snow: true }
        const full = dress(SCENES[name] ?? '', sky, 128000, name)
        const strip = dress(STRIPS[name] ?? '', sky, 58000, name)
        expect([full.length <= 128000, strip.length <= 58000, full.includes('light-dark('), full.includes('.wx{display:none}')]).toEqual([true, true, false, true])
        expect(full.endsWith('</svg>')).toBe(true)
      }
    }
  }
  expect(dress(SCENES.rain ?? '', null, 128000)).toBe(SCENES.rain ?? '')
  expect(dress(SCENES.spring ?? '', { fall: 'none', clouds: 0, night: false, snow: true }, 128000, 'spring').includes('class="qs"')).toBe(true)
  expect(dress(SCENES.winter ?? '', { fall: 'none', clouds: 0, night: false, snow: true }, 128000, 'winter').includes('class="qs"')).toBe(false)
})

const started = async ($: any, on: On) => {
  on('command.register', (_, e: any) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.complete', (_, e: any) => ({ text: e.answer }) as any)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
}

test('due dates: typed words become a date, and dated tasks sort first', async ($, on) => {
  // Wednesday, December 23, 2026, at noon.
  const wed = new Date(2026, 11, 23, 12)
  expect(dueOf('essay friday', wed)).toEqual({ text: 'essay', due: '2026-12-25' })
  expect(dueOf('quiz due tomorrow', wed)).toEqual({ text: 'quiz', due: '2026-12-24' })
  expect(dueOf('lab 1/15', wed)).toEqual({ text: 'lab', due: '2027-01-15' })
  expect(dueOf('test on Jan 4th', wed)).toEqual({ text: 'test', due: '2027-01-04' })
  expect(dueOf('call grandma wednesday', wed).due).toBe('2026-12-30')
  expect(dueOf('read next friday', wed).due).toBe('2027-01-01')
  expect(dueOf('watch the sun set', wed)).toEqual({ text: 'watch the sun set' })
  expect(dueOf('today', wed)).toEqual({ text: 'today', due: '2026-12-23' })
  expect(dueLabel('2026-12-23', wed).label).toBe('Today')
  expect(dueLabel('2026-12-24', wed).label).toBe('Tomorrow')
  expect(dueLabel('2026-12-25', wed).label).toBe('Fri')
  expect(dueLabel('2027-01-15', wed).label).toBe('Jan 15')
  expect(dueLabel('2026-12-21', wed)).toEqual({ label: 'Overdue · Mon', isLate: true, isSoon: false })
  expect(
    inOrder([
      { id: 1, text: 'a', isDone: false },
      { id: 2, text: 'b', isDone: false, due: '2027-01-02' },
      { id: 3, text: 'c', isDone: true, due: '2026-12-24' },
      { id: 4, text: 'd', isDone: false, due: '2026-12-24' },
    ]).map(one => one.id),
  ).toEqual([4, 2, 1, 3])
})

test('a task typed with a date shows when it is due', async ($, on) => {
  const { saved, clock } = world(on)
  await clock.set?.(new Date(2026, 11, 23, 12).getTime())
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-todo' })
  await ui.input({ key: 'new-0', text: 'essay tomorrow' })
  expect(saved()[0]).toEqual({ id: 1, text: 'essay', isDone: false, due: expect.any(String) })
  expect(JSON.stringify(await ui.drawn()).includes('"essay"')).toBe(true)
  await ui.unmount()
})

const CORNER = { plugin: 'cozy-claude', component: 'BesidePrompt', requestId: 'corner', surface: 'desktop', props: { maxColumns: 20, floatRows: 6, floatColumns: 80, isWorking: false, view: {} } } as any

test('hiding leaves no bar, only the critter on the chat bar corner, which brings it back', async ($, on) => {
  const { look } = world(on)
  on('ui.render', { component: 'AbovePrompt' }, () => ({ type: 'engine', ref: 0 }) as any)
  on('ui.render', { component: 'BesidePrompt' }, () => ({ type: 'engine', ref: 0 }) as any)
  const ui = await $.ui.mount(BAR)
  const corner = await $.ui.mount(CORNER)
  expect(await corner.find({ key: 'peek' })).toBe(undefined)
  await ui.press({ key: 'hide' })
  expect(JSON.parse(look.text ?? '{}').hidden).toBe(true)
  expect(await ui.find({ key: 'tab-todo' })).toBe(undefined)
  expect(await ui.find({ type: 'Button' })).toBe(undefined)
  expect((await corner.find({ key: 'peek' })) !== undefined).toBe(true)
  expect(JSON.stringify(await corner.drawn()).includes('"anchor":"above"')).toBe(true)
  await corner.pointer({ type: 'down', x: 2, y: 0, button: 'left' } as any)
  await corner.pointer({ type: 'up', x: 2, y: 0, button: 'left' } as any)
  expect(JSON.parse(look.text ?? '{}').hidden).toBe(false)
  expect(await corner.find({ key: 'peek' })).toBe(undefined)
  expect((await ui.find({ key: 'tab-todo' })) !== undefined).toBe(true)
  await corner.unmount()
  await ui.unmount()
})

test('saved prompts go into the chat bar, and new ones can be saved and deleted', async ($, on) => {
  const { filled, extra } = world(on)
  await started($, on)
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-prompts' })
  expect(JSON.stringify(await ui.drawn()).includes('Explain it simpler')).toBe(true)
  await ui.press({ key: 'use-2' })
  expect(filled).toEqual(['Explain it simpler'])
  expect(await ui.find({ key: 'use-1' })).toBe(undefined)
  await ui.press({ key: 'tab-prompts' })
  await ui.input({ key: 'prompts-new-0', text: 'Make flashcards from this' })
  expect(JSON.parse(extra['cozy-claude-prompts.json']?.text ?? '[]').at(-1)).toEqual({ id: 5, text: 'Make flashcards from this' })
  await ui.press({ key: 'prompts-delete-1' })
  expect(JSON.parse(extra['cozy-claude-prompts.json']?.text ?? '[]').map((one: any) => one.id)).toEqual([2, 3, 4, 5])
  await ui.unmount()
})

test('quick notes are kept in one file for every chat', async ($, on) => {
  const { extra } = world(on)
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-notes' })
  await ui.input({ key: 'notes-new-0', text: 'locker 214' })
  await ui.input({ key: 'notes-new-1', text: 'bring calculator' })
  expect(JSON.parse(extra['cozy-claude-notes.json']?.text ?? '[]')).toEqual([
    { id: 1, text: 'locker 214' },
    { id: 2, text: 'bring calculator' },
  ])
  await ui.press({ key: 'notes-delete-1' })
  expect(JSON.stringify(await ui.drawn()).includes('locker')).toBe(false)
  await ui.unmount()
})

const reply = (id: string, text: string) => ({ plugin: 'cozy-claude', component: 'AssistantMessage', requestId: id, surface: 'desktop', props: { text, isFirstOfReply: false } }) as any
const ANSWER = 'Portland is overcast and dry, so the gray lake fits.'

test('a finished reply beeps, gets the Answer bar, and reads only the answer aloud', async ($, on) => {
  const { played, spoke, store } = world(on)
  on('ui.render', { component: 'AssistantMessage' }, ($, e) => $.ui.resolve(e).Text({ children: e.props.text }))
  await started($, on)
  const notes = await $.ui.mount(reply('a', 'The data has what is needed.'))
  const answer = await $.ui.mount(reply('b', ANSWER))
  expect(await answer.find({ key: 'speak-b' })).toBe(undefined)
  await $.turn.complete({ answer: ANSWER, durationMs: 9, isAborted: false, turnId: 't1', reason: 'answer' } as any)
  expect(played).toEqual(['sounds/done.wav'])
  expect(store.answers).toEqual([fingerprint(ANSWER)])
  expect(JSON.stringify(await answer.drawn()).includes('Answer')).toBe(true)
  expect(JSON.stringify(await notes.drawn()).includes('Answer')).toBe(false)
  // The speaker is a drawn icon with an exclamation mark, not an emoji.
  const speaker = JSON.stringify(await answer.find({ key: 'speak-b' }))
  expect([speaker.includes('Svg'), speaker.includes('\\u{1F50A}') || speaker.includes('\u{1F50A}')]).toEqual([true, false])
  await answer.press({ key: 'speak-b' })
  expect(spoke).toEqual([ANSWER])
  await $.turn.complete({ answer: 'stopped', durationMs: 9, isAborted: true, turnId: 't2', reason: 'aborted' } as any)
  expect(played).toHaveLength(1)
  await answer.unmount()
  await notes.unmount()
})

test('chat switches turn off the beep, the Answer bar and its speaker', async ($, on) => {
  const { played, look } = world(on)
  on('ui.render', { component: 'AssistantMessage' }, ($, e) => $.ui.resolve(e).Text({ children: e.props.text }))
  await started($, on)
  const bar = await $.ui.mount(BAR)
  await bar.press({ key: 'tab-mods' })
  await bar.press({ key: 'page-chat' })
  await bar.press({ key: 'flip-readAnswer' })
  const answer = await $.ui.mount(reply('b', ANSWER))
  await $.turn.complete({ answer: ANSWER, durationMs: 9, isAborted: false, turnId: 't1', reason: 'answer' } as any)
  expect(JSON.stringify(await answer.drawn()).includes('Answer')).toBe(true)
  expect(await answer.find({ key: 'speak-b' })).toBe(undefined)
  await bar.press({ key: 'flip-answerBar' })
  await bar.press({ key: 'page-sound' })
  await bar.press({ key: 'flip-done' })
  expect(JSON.parse(look.text ?? '{}')).toMatchObject({ readAnswer: false, answerBar: false, done: false })
  expect(JSON.stringify(await answer.drawn()).includes('Answer')).toBe(false)
  await $.turn.complete({ answer: 'again', durationMs: 9, isAborted: false, turnId: 't2', reason: 'answer' } as any)
  expect(played).toHaveLength(1)
  await answer.unmount()
  await bar.unmount()
})

test('bubble colors and background sounds reach the theme: an outline on your messages only', async ($, on) => {
  const { themes, look } = world(on)
  look.text = '{"background":"rain","weather":false}'
  await started($, on)
  const last = () => themes.filter(t => t !== 'clear').at(-1)
  const edge = (rule: any) => rule.fill.vector.paths.find((one: any) => one.strokeWidth !== undefined)?.color
  const band = (rule: any) => rule.fill.vector.paths[0].color
  expect(last().sound.ambience.layers.length).toBe(3)
  // Your messages get an outlined, faintly tinted bubble, gray while no color is picked; Claude's get none.
  const grayEdge = edge(last().style.UserMessage)
  expect(grayEdge).toMatch(/^#/)
  const gray = band(last().style.UserMessage)
  expect(gray).toMatch(/^#[0-9a-f]{6}$/)
  expect(last().style.UserMessage.backgroundColor).toBe(gray)
  expect(last().style.UserMessage.paddingRight > last().style.UserMessage.paddingLeft).toBe(true)
  expect(last().style.AssistantMessage).toBe(undefined)
  const quiet = last().sound.ambience.layers[0].gain
  const bar = await $.ui.mount(BAR)
  await bar.press({ key: 'tab-mods' })
  await bar.press({ key: 'page-chat' })
  await bar.press({ key: 'bubble-blue' })
  expect(edge(last().style.UserMessage) !== grayEdge).toBe(true)
  expect(band(last().style.UserMessage) !== gray).toBe(true)
  expect(last().style.AssistantMessage).toBe(undefined)
  expect(JSON.stringify(await bar.drawn()).includes('#4a90e2')).toBe(true)
  await bar.press({ key: 'page-sound' })
  await bar.press({ key: 'volume-loud' })
  expect(last().sound.ambience.layers[0].gain > quiet).toBe(true)
  await bar.press({ key: 'flip-sound' })
  expect(last().sound).toBe(undefined)
  await bar.press({ key: 'page-chat' })
  await bar.press({ key: 'page-chat' })
  await bar.press({ key: 'bubble-off' })
  expect(band(last().style.UserMessage)).toBe(gray)
  expect(edge(last().style.UserMessage)).toBe(grayEdge)
  await bar.unmount()
})

test('every background has its own sound, and real rain or snow takes over', () => {
  for (const scene of Object.keys(SCENES)) {
    const sound = ambienceFor(scene, undefined, 'loud')
    expect([scene, (sound?.layers.length ?? 0) > 0, (sound?.layers ?? []).every(l => (l.gain ?? 0) <= 1)]).toEqual([scene, true, true])
  }
  expect(ambienceFor('summer', 'rain', 'quiet')).toEqual(ambienceFor('rain', undefined, 'quiet'))
  expect(ambienceFor('rain', 'flurries', 'quiet')).toEqual(ambienceFor('winter', undefined, 'quiet'))
  expect(spoken('**Short answer:** yes.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```js\ncode()\n```\nSee [the map](https://x.y).')).toBe('Short answer: yes. , a , b , , 1 , 2 , See the map.')
})

test('scrolling a long tab never closes it', async ($, on) => {
  const { clock } = world(on)
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-mods' })
  await ui.redraw({ ...BAR.props, isFocused: true })
  await clock.advance(5000)
  await ui.redraw({ ...BAR.props, isFocused: false, scroll: { offset: 3, bodyRows: 30 } })
  await clock.advance(300)
  expect((await ui.find({ key: 'page-chat' })) !== undefined).toBe(true)
  await ui.press({ key: 'page-chat' })
  expect((await ui.find({ key: 'bubble-blue' })) !== undefined).toBe(true)
  expect(await ui.find({ key: 'background-rain' })).toBe(undefined)
  await ui.unmount()
})

test('an older pair of outline colors carries over as the one bubble color', async ($, on) => {
  const { themes, look } = world(on)
  look.text = '{"background":"rain","weather":false,"youLine":"off","claudeLine":"pink"}'
  await started($, on)
  const rule = themes.filter(t => t !== 'clear').at(-1).style.UserMessage
  expect(rule.fill.vector.paths.length).toBe(2)
  expect(rule.fill.vector.paths[0].color).toBe(rule.backgroundColor)
  expect(rule.fill.vector.paths[0].color).not.toBe(shadeOf('#8a8f98'))
})

const EDGE = { ...CORNER, props: { ...CORNER.props, maxColumns: 20, floatColumns: 140, floatRows: 6 } }

test('the closed bar floats as a strip on the message box, with no panel', async ($, on) => {
  const { look, clock } = world(on)
  on('ui.render', { component: 'AbovePrompt' }, () => ({ type: 'engine', ref: 0 }) as any)
  on('ui.render', { component: 'BesidePrompt' }, () => ({ type: 'engine', ref: 0 }) as any)
  const strip = await $.ui.mount(EDGE)
  await clock.advance(10)
  const ui = await $.ui.mount(BAR)
  expect(['c1', (await strip.find({ type: 'Client' })) !== undefined]).toEqual(['c1', true])
  expect(['c5', (await ui.find({ type: 'Button' })) === undefined]).toEqual(['c5', true])
  // The message box lies under the region's lower row, from column 20, 80 wide.
  await strip.resize({ columns: 120, rows: 5 })
  await strip.setBeneath([{ x: 20, y: 3, columns: 80, rows: 2, kind: 'interface' }])
  expect(['c8', JSON.stringify(await strip.drawn({ in: 'strip' })).includes('"left":20')]).toEqual(['c8', true])
  // "To-do", the second word, after "Today" and a gap.
  await strip.pointer({ type: 'down', x: 30, y: 1, button: 'left' } as any)
  await strip.pointer({ type: 'up', x: 30, y: 1, button: 'left' } as any)
  expect(['c2', (await ui.find({ type: 'Input' })) !== undefined]).toEqual(['c2', true])
  // With a tab open, the tabs move into the panel and the strip steps aside.
  expect(['c3', (await ui.find({ key: 'tab-todo' })) !== undefined]).toEqual(['c3', true])
  expect(['c6', (await strip.find({ type: 'Client' })) === undefined]).toEqual(['c6', true])
  await ui.press({ key: 'tab-todo' })
  expect(['c7', (await ui.find({ type: 'Input' })) === undefined]).toEqual(['c7', true])
  expect(['c4', (await strip.find({ type: 'Client' })) !== undefined]).toEqual(['c4', true])
  // The critter at the right end hides it all, leaving the peeking head.
  await strip.resize({ columns: 120, rows: 5 })
  await strip.setBeneath([{ x: 20, y: 3, columns: 80, rows: 2, kind: 'interface' }])
  await strip.pointer({ type: 'down', x: 98, y: 1, button: 'left' } as any)
  await strip.pointer({ type: 'up', x: 98, y: 1, button: 'left' } as any)
  expect(['c9', JSON.parse(look.text ?? '{}').hidden]).toEqual(['c9', true])
  expect(['c10', JSON.stringify(await strip.drawn()).includes('peek-client')]).toEqual(['c10', true])
  await ui.unmount()
  await strip.unmount()
})

test('with no room on the message box edge, the bar keeps its own row', async ($, on) => {
  world(on)
  const strip = await $.ui.mount({ ...CORNER, props: { ...CORNER.props, maxColumns: 0, floatColumns: 30 } })
  const ui = await $.ui.mount(BAR)
  expect((await ui.find({ key: 'tab-todo' })) !== undefined).toBe(true)
  await ui.unmount()
  await strip.unmount()
})

test('the critters keep their original pixels and moves', () => {
  const still = buddyFrame(0, false)
  expect(still.filter(r => r.ink === 'eye')).toHaveLength(2)
  expect(buddyFrame(4500, false).filter(r => r.ink === 'eye')).toHaveLength(0)
  expect(buddyFrame(9900, false)[0]?.y).toBe(7)
  expect(JSON.stringify(buddyFrame(0, true))).not.toBe(JSON.stringify(buddyFrame(250, true)))
  expect(peekFrame(0).filter(r => r.ink === 'eye').map(r => r.x)).toEqual([4, 8])
  expect(peekFrame(6500).filter(r => r.ink === 'eye').map(r => r.x)).toEqual([5, 9])
  expect(boxOf([{ x: 0, y: 0, columns: 10, rows: 2, kind: 'interface' }, { x: 14, y: 2, columns: 80, rows: 1, kind: 'interface' }])).toEqual({ x: 14, y: 2, columns: 80, rows: 1, kind: 'interface' })
})

// A BMP like the Mac's picture tool writes: 24 bits bottom-up, or 32 bits with
// color masks and see-through pixels, top-down.
const bmp = (wide: number, tall: number, pixel: (x: number, y: number) => number[], bits: 24 | 32 = 24) => {
  const stride = Math.floor((bits * wide + 31) / 32) * 4
  const start = bits === 24 ? 54 : 14 + 108
  const bytes = new Uint8Array(start + stride * tall)
  const view = new DataView(bytes.buffer)
  bytes.set([0x42, 0x4d])
  view.setUint32(2, bytes.length, true)
  view.setUint32(10, start, true)
  view.setUint32(14, bits === 24 ? 40 : 108, true)
  view.setInt32(18, wide, true)
  view.setInt32(22, bits === 24 ? tall : -tall, true)
  view.setUint16(26, 1, true)
  view.setUint16(28, bits, true)
  view.setUint32(30, bits === 24 ? 0 : 3, true)
  if (bits === 32) {
    ;[0x00ff0000, 0x0000ff00, 0x000000ff, 0xff000000].forEach((mask, i) => view.setUint32(54 + i * 4, mask, true))
  }
  for (let y = 0; y < tall; y++) {
    const row = bits === 24 ? tall - 1 - y : y
    for (let x = 0; x < wide; x++) {
      const [r, g, b, a = 255] = pixel(x, y)
      const at = start + row * stride + x * (bits / 8)
      if (bits === 24) bytes.set([b!, g!, r!], at)
      else view.setUint32(at, ((a << 24) | (r! << 16) | (g! << 8) | b!) >>> 0, true)
    }
  }
  return bytes
}

test('a picture is read from the BMP the computer makes of it', () => {
  const plain = readBmp(bmp(3, 2, (x, y) => [x * 100, y * 200, 50]))
  expect([plain.wide, plain.tall, [...plain.rgb.slice(0, 6)], [...plain.rgb.slice(15, 18)]]).toEqual([3, 2, [0, 0, 50, 100, 0, 50], [200, 200, 50]])
  // A see-through pixel shows the dark gray under it.
  const clear = readBmp(bmp(2, 1, x => (x === 0 ? [255, 0, 0, 255] : [255, 255, 255, 0]), 32))
  expect([...clear.rgb]).toEqual([255, 0, 0, 20, 24, 32])
  expect(() => readBmp(new Uint8Array(60))).toThrow()
  expect([...fromBase64('AAEC/w==')]).toEqual([0, 1, 2, 255])
})

test('a picture becomes pixel squares with animations, small enough to draw', () => {
  const sunset = readBmp(bmp(160, 100, (x, y) => (y < 50 ? [250, 120 + y, 60] : [20 + (x % 7), 40, 90 + ((x * y) % 30)])))
  const effects = [
    { kind: 'twinkle' as const, x: 0, y: 0, w: 1, h: 0.4 },
    { kind: 'shimmer' as const, x: 0, y: 0.6, w: 1, h: 0.4 },
    { kind: 'flicker' as const, x: 0.4, y: 0.7, w: 0.1, h: 0.1 },
    { kind: 'snow' as const, x: 0, y: 0, w: 1, h: 1 },
  ]
  const svg = drawPicture(sunset, effects, 42)
  expect(svg.startsWith('<svg') && svg.includes('</style>') && svg.endsWith('</svg>')).toBe(true)
  expect(svg.length <= 120000).toBe(true)
  // A small picture is drawn whole, a square for each of its pixels.
  expect(svg.includes('viewBox="0 0 160 100"')).toBe(true)
  expect(['@keyframes k0b', '@keyframes k1b', '@keyframes k2g', '@keyframes k3m'].every(one => svg.includes(one))).toBe(true)
  expect(drawPicture(sunset, effects, 42)).toBe(svg)
  expect(svg.includes('<image') || svg.includes('<script')).toBe(false)
  // Noise, the worst case, still fits with fewer squares.
  let seed = 1
  const noise = readBmp(bmp(160, 120, () => [0, 1, 2].map(() => ((seed = (seed * 1103515245 + 12345) % 2147483648) >> 8) % 256)))
  expect(drawPicture(noise, effects, 1).length <= 120000).toBe(true)
})

test("Claude's look at a picture is kept to what the mod can draw and play", () => {
  const seen = seenFrom(
    'Here: {"name":"Campfire night","sounds":["fire","crickets","laser","fire","night","birds"],"effects":[{"kind":"flicker","x":0.4,"y":0.7,"w":2,"h":0.1},{"kind":"lasers","x":0,"y":0,"w":1,"h":1}]}',
    ['fire', 'crickets', 'night', 'birds'],
  )
  expect(seen).toEqual({ name: 'Campfire', sounds: ['fire', 'crickets', 'night'], effects: [{ kind: 'flicker', x: 0.4, y: 0.7, w: 0.6, h: 0.1 }] })
  expect(seenFrom('no idea', ['fire'])).toEqual({ name: 'Picture', sounds: [], effects: [] })
  // One word, then a number for each picture with that word.
  expect(namedPicture('Snow', {})).toEqual({ name: 'Snow 1', counts: { Snow: 1 } })
  expect(namedPicture('Snow', { Snow: 1, Beach: 3 })).toEqual({ name: 'Snow 2', counts: { Snow: 2, Beach: 3 } })
  expect((mixFor(['fire', 'crickets', 'waves'], 'loud')?.layers.length ?? 0) <= 8).toBe(true)
  expect(mixFor(['nothing'], 'loud')).toBe(undefined)
})

test('only a short "background" with a picture makes one', () => {
  for (const yes of ['background', 'Background.', 'make this my background!', 'Use it as my background', 'set as background', 'make this picture my wallpaper']) {
    expect([yes, isPictureAsk(yes)]).toEqual([yes, true])
  }
  for (const no of ['why is the background broken', 'fix the background', 'what is this?', '', 'background music']) {
    expect([no, isPictureAsk(no)]).toEqual([no, false])
  }
})

test('your own picture shows as the background, with its own sounds', async ($, on) => {
  const { themes, look, extra } = world(on)
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><style>.p0{fill:#123456}</style><path class="p0" d="M0 0h4v4h-4z"/></svg>'
  look.text = '{"background":"mine","weather":false}'
  // Gone: no background at all.
  await started($, on)
  expect(themes.filter(t => t !== 'clear').at(-1)?.backdrop).toBe(undefined)
  extra['cozy-claude-picture.json']!.text = JSON.stringify({ name: 'Campfire night', svg, sounds: ['fire'], made: 5 })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const last = themes.filter(t => t !== 'clear').at(-1)
  expect(last.backdrop.scene).toBe('mine')
  expect(last.sound.ambience.layers.length).toBe(2)
  const ui = await $.ui.mount({ plugin: 'cozy-claude', component: 'Backdrop', requestId: 'mine', surface: 'desktop', props: { scene: 'mine', plugin: 'cozy-claude', glass: false } } as any)
  expect(JSON.stringify(await ui.find({ type: 'Svg' })).includes('#123456')).toBe(true)
  await ui.unmount()
  const bar = await $.ui.mount(BAR)
  await bar.press({ key: 'tab-mods' })
  expect(JSON.stringify(await bar.drawn()).includes('"Campfire night"')).toBe(true)
  await bar.unmount()
})

test('every outline color keeps white words readable on it', () => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)
  }
  for (const hex of ['#3ddc6a', '#d97757', '#4a90e2', '#9b6bdf', '#e86aa6', '#8a8f98']) {
    expect(1.05 / (light(outlineOf(hex as `#${string}`)) + 0.05) >= 4.5).toBe(true)
  }
})

test('in light mode, dark words read on every pale bubble', () => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)
  }
  for (const hex of ['#3ddc6a', '#d97757', '#4a90e2', '#9b6bdf', '#e86aa6', '#8a8f98']) {
    const pale = paleOf(hex as `#${string}`)
    expect(pale).toMatch(/^#[0-9a-f]{6}$/)
    expect((light(pale) + 0.05) / (light('#1f1f1f') + 0.05) >= 7).toBe(true)
  }
})

test('the Commands tab says what a clicked command does, and pins recent ones', async ($, on) => {
  const { filled, extra, clock } = world(on)
  on('command.list', () => ({ value: [
    { name: 'compact', description: 'Shorten the conversation to save room', source: 'builtin' },
    { name: 'help', description: 'Show help', source: 'builtin' },
    { name: 'cozy', description: 'Switch your mods on and off', source: 'plugin' },
  ] }) as any)
  await started($, on)
  const saved = () => JSON.parse(extra['cozy-claude-commands.json']?.text ?? '{}')
  extra['cozy-claude-commands.json'] = { text: JSON.stringify({ pinned: ['cozy'], recent: ['compact', 'help', 'cozy'] }), version: 1 }
  // The open tab is kept between drawings, so open it only where it is shut.
  const openIt = async (ui: any) => {
    if ((await ui.find({ key: 'commands-all' })) === undefined) await ui.press({ key: 'tab-commands' })
  }
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...BAR, surface })
    await openIt(ui)
    await clock.advance(5000)
    await ui.press({ key: 'commands-all' })
    const drawn = JSON.stringify(await ui.drawn())
    expect([drawn.includes("Claude's own"), drawn.includes('From mods and skills'), drawn.includes('Shorten the conversation to save room')]).toEqual([true, true, false])
    // A click on a name shows what it does; a second click hides it again.
    await ui.press({ key: 'command-compact' })
    expect((await ui.find({ key: 'command-about' }))?.text?.includes('Shorten the conversation to save room')).toBe(true)
    await ui.press({ key: 'command-compact' })
    expect(await ui.find({ key: 'command-about' })).toBe(undefined)
    // No pins on this page: those are on Pinned & recent.
    expect(await ui.find({ key: 'pin-compact' })).toBe(undefined)
    await ui.press({ key: 'commands-mine' })
    expect(await ui.find({ key: 'pin-cozy' })).toBe(undefined)
    expect((await ui.find({ key: 'unpin-cozy' })) !== undefined).toBe(true)
    expect((await ui.find({ key: 'pin-compact' })) !== undefined).toBe(true)
    await ui.unmount()
  }
  const ui = await $.ui.mount(BAR)
  await openIt(ui)
  await ui.press({ key: 'commands-all' })
  await ui.press({ key: 'command-help' })
  await ui.press({ key: 'use-command-help' })
  expect(filled.at(-1)).toBe('/help ')
  await ui.press({ key: 'tab-commands' })
  await ui.press({ key: 'commands-mine' })
  await ui.press({ key: 'pin-compact' })
  expect(saved().pinned).toEqual(['cozy', 'compact'])
  await ui.press({ key: 'unpin-cozy' })
  expect(saved()).toEqual({ pinned: ['compact'], recent: ['cozy', 'compact', 'help'] })
  await ui.unmount()
})

test('recent commands come newest first, without the pinned ones', () => {
  let saved = { pinned: ['cozy'], recent: [] as string[] }
  for (const name of ['help', 'compact', 'cozy', 'help', 'bad name!']) saved = used(saved, name)
  expect(saved.recent).toEqual(['help', 'cozy', 'compact'])
  expect(recentOf(saved)).toEqual(['help', 'compact'])
  expect(recentOf(pin(saved, 'help'))).toEqual(['compact'])
  expect(unpin(saved, 'cozy').pinned).toEqual([])
})

test('the bubble is one solid shade, so the box the app lays under the words matches it', () => {
  for (const hex of ['#3ddc6a', '#d97757', '#4a90e2', '#9b6bdf', '#e86aa6', '#8a8f98']) {
    expect(shadeOf(hex as `#${string}`)).toMatch(/^#[0-9a-f]{6}$/)
  }
})

test('Choose a picture opens the Open window and makes a background from the pick', async ($, on) => {
  const { extra, look, chooser } = world(on)
  const pixels = bmp(8, 6, (x, y) => [x * 30, y * 40, 120])
  chooser.pixels = btoa(String.fromCharCode(...pixels))
  on('fs.remove', () => ({ value: undefined }) as any)
  on('model.complete', () => ({ value: { isAnswered: false, text: '' } }) as any)
  await started($, on)
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-mods' })
  // Closing the window without a pick changes nothing.
  await ui.press({ key: 'picture-choose' })
  expect([chooser.ran, extra['cozy-claude-picture.json']?.text]).toEqual([['open window'], undefined])
  chooser.picked = '/pics/campfire.heic\n'
  await ui.press({ key: 'picture-choose' })
  expect(chooser.ran.slice(1, 3)).toEqual(['open window', 'format from /pics/campfire.heic'])
  expect(JSON.parse(extra['cozy-claude-picture.json']?.text ?? '{}').name).toBe('Picture 1')
  expect(JSON.parse(look.text ?? '{}').background).toBe('mine')
  expect(JSON.stringify(await ui.drawn()).includes('Choose a new picture')).toBe(true)
  await ui.unmount()
})

test('lone specks melt away, but a thin branch keeps its shape', () => {
  // A 12 by 8 field of color 0, a one-square-thick branch of color 1 across row 4,
  // and lone specks of color 2.
  const ink = new Uint8Array(12 * 8)
  for (let x = 0; x < 12; x++) ink[4 * 12 + x] = 1
  ink[1 * 12 + 3] = 2
  ink[6 * 12 + 8] = 2
  const flat = flatten(ink, 12, 8, 3, 1)
  expect([flat[1 * 12 + 3], flat[6 * 12 + 8]]).toEqual([0, 0])
  expect(Array.from({ length: 10 }, (_, i) => flat[4 * 12 + 1 + i])).toEqual(new Array(10).fill(1))
})

test('your own picture can be zoomed out, with its edge colors around it', async ($, on) => {
  const art = drawPicture(readBmp(bmp(40, 30, (x, y) => (y < 10 ? [180, 200, 230] : y > 20 ? [240, 240, 245] : [120, 90, 60]))), [], 2)
  expect(zoomed(art, 1)).toBe(art)
  const out = zoomed(art, 0.8)
  expect(out.includes('viewBox="-5 -4 50 38"')).toBe(true)
  // The sky's blue above, the snow's white below.
  expect([out.includes('.et{fill:#b4c8e6}'), out.includes('.eb{fill:#f0f0f5}'), out.includes('<path class="et"')]).toEqual([true, true, true])
  const { look, extra } = world(on)
  look.text = '{"background":"mine","weather":false,"zoom":"far"}'
  extra['cozy-claude-picture.json']!.text = JSON.stringify({ name: 'Yard', svg: art, sounds: [], made: 5 })
  await started($, on)
  const ui = await $.ui.mount({ plugin: 'cozy-claude', component: 'Backdrop', requestId: 'mine', surface: 'desktop', props: { scene: 'mine', plugin: 'cozy-claude', glass: false } } as any)
  expect(JSON.stringify(await ui.find({ type: 'Svg' })).includes('viewBox=\\"-13 -9 65 48\\"')).toBe(true)
  await ui.unmount()
  const bar = await $.ui.mount(BAR)
  await bar.press({ key: 'tab-mods' })
  await bar.press({ key: 'zoom-fill' })
  expect(JSON.parse(look.text ?? '{}').zoom).toBe('fill')
  await bar.unmount()
})

test('background motion moves in small steps, so the chat does not lag', () => {
  for (const scene of Object.keys(SCENES)) {
    const out = stepped(SCENES[scene]!)
    // Every animation steps; none glides.
    expect([scene, /animation:[\w-]+ [\d.]+s (linear|ease)/.test(out), out.length <= 131072]).toEqual([scene, false, true])
  }
  expect(stepped('<svg><path style="animation:k0m 7.5s linear -2s infinite"/></svg>')).toBe('<svg><path style="animation:k0m 7.5s steps(60) -2s infinite"/></svg>')
  expect(stepped('<svg><style>.a{animation:fa 3s infinite}</style></svg>')).toBe('<svg><style>.a{animation:fa 3s steps(24) infinite}</style></svg>')
})

test('the Eyes page sets text size and a calmer background', async ($, on) => {
  const { themes, look } = world(on)
  look.text = '{"background":"winter","weather":false}'
  await started($, on)
  const last = () => themes.filter(t => t !== 'clear').at(-1)
  expect([last().style.Text, last().backdrop.glass.opacity]).toEqual([undefined, 0.6])
  const bar = await $.ui.mount(BAR)
  await bar.press({ key: 'tab-mods' })
  await bar.press({ key: 'page-eyes' })
  await bar.press({ key: 'eyes-text-larger' })
  expect([last().style.Text.fontSize, last().style.UserMessage.fontSize]).toEqual([17, 17])
  await bar.press({ key: 'eyes-calm-calm' })
  expect(last().backdrop.glass.opacity).toBe(0.88)
  expect(JSON.parse(look.text ?? '{}')).toMatchObject({ textSize: 'larger', calm: 'calm' })
  await bar.unmount()
  // Calm: the background holds still.
  const ui = await $.ui.mount({ plugin: 'cozy-claude', component: 'Backdrop', requestId: 'w', surface: 'desktop', props: { scene: 'winter', plugin: 'cozy-claude', glass: false } } as any)
  expect(JSON.stringify(await ui.find({ type: 'Svg' })).includes('animation:none')).toBe(true)
  await ui.unmount()
})

test('Today shows your calendar, the next event on the closed bar, and what is due', async ($, on) => {
  const { calendar, clock, file, filled } = world(on)
  // Noon today, on the test's clock.
  const noon = new Date(10000)
  noon.setHours(12, 0, 0, 0)
  if (noon.getTime() < 10000) noon.setDate(noon.getDate() + 1)
  await clock.advance(noon.getTime() - 10000)
  const at = (minutes: number) => noon.getTime() + minutes * 60000
  calendar.stdout = JSON.stringify({
    access: 'ok',
    events: [
      { title: 'Lunch', start: at(-60), end: at(-20), allDay: false, calendar: 'Home' },
      { title: 'Biology', start: at(25), end: at(85), allDay: false, calendar: 'School' },
      { title: 'Soccer', start: at(300), end: at(390), allDay: false, calendar: 'Home' },
      { title: 'Winter break', start: at(-720), end: at(720), allDay: true, calendar: 'School' },
      { title: 'Math', start: at(24 * 60 - 240), end: at(24 * 60 - 180), allDay: false, calendar: 'School' },
    ],
  })
  file.text = JSON.stringify([{ id: 1, text: 'Lab report', isDone: false, due: dayOf(noon) }, { id: 2, text: 'Read ch. 4', isDone: false }])
  file.version = 1
  await started($, on)
  await clock.advance(5000)
  const ui = await $.ui.mount(BAR)
  // Closed: the next event and how soon.
  expect((await ui.find({ key: 'next-event' }))?.text).toBe('Biology in 25 min')
  await ui.press({ key: 'tab-today' })
  const drawn = JSON.stringify(await ui.drawn())
  expect(['Winter break', 'Lunch', 'Biology', 'Soccer', 'Due today', 'Lab report', 'Tomorrow: Math'].map(one => drawn.includes(one))).toEqual(new Array(7).fill(true))
  expect(drawn.includes('Read ch. 4')).toBe(false)
  // Ask Claude: a plan around what is left of the day.
  await ui.press({ key: 'today-ask-1' })
  expect(filled.at(-1)?.includes('"Lab report"') && filled.at(-1)?.includes('Biology') && !filled.at(-1)?.includes('Lunch')).toBe(true)
  // Ten minutes before, it stands out.
  await clock.advance(16 * 60000)
  expect(JSON.stringify(await ui.find({ key: 'next-event' })).includes('"bold":true')).toBe(true)
  await ui.unmount()
})

test('Today says how to allow the calendar when the Mac says no', async ($, on) => {
  const { calendar, clock } = world(on)
  calendar.stdout = '{"access":"denied","events":[]}'
  await started($, on)
  await clock.advance(10)
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-today' })
  expect(JSON.stringify(await ui.drawn()).includes('Privacy & Security')).toBe(true)
  expect((await ui.find({ key: 'calendar-retry' })) !== undefined).toBe(true)
  await ui.unmount()
})

test('each to-do has Ask Claude, and Claude can add to-dos', async ($, on) => {
  const { file, filled } = world(on)
  on('tool.register', (_, e: any) => ({ value: { tool: `mcp__cozy-claude__${e.name}` } }) as any)
  file.text = JSON.stringify([{ id: 1, text: 'Essay', isDone: false }])
  file.version = 1
  await started($, on)
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-todo' })
  await ui.press({ key: 'ask-1' })
  expect(filled.at(-1)?.startsWith('Help me get this done: "Essay"')).toBe(true)
  await ui.unmount()
  const answer: any = await ($ as any).tool.call({ tool: 'mcp__cozy-claude__add_todos', tasks: ['quiz tomorrow', 'buy poster board'] })
  expect(JSON.parse(file.text ?? '[]').map((one: any) => one.text)).toEqual(['Essay', 'quiz', 'buy poster board'])
  expect(JSON.stringify(answer).includes('Added 2')).toBe(true)
})

test('the calendar script answer is checked, and countdowns read naturally', () => {
  expect(dayFrom('not json')).toEqual({ access: 'unknown', events: [] })
  expect(dayFrom('{"access":"denied"}')).toEqual({ access: 'denied', events: [] })
  const e = { title: 'Art', start: 60 * 60000 * 2 + 10 * 60000, end: 0, allDay: false, calendar: '' }
  expect([untilLabel(e, 0), untilLabel({ ...e, start: 5 * 60000 }, 0), untilLabel({ ...e, start: 0 }, 1)]).toEqual(['in 2 h 10 min', 'in 5 min', 'now'])
})

test('calendar links are read, with weekly classes, skipped and moved days, and time zones', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'X-WR-CALNAME:School',
    // Biology, Mondays and Wednesdays 9:00 to 9:50 Pacific, from Sept 7, 2026.
    'BEGIN:VEVENT',
    'UID:bio',
    'SUMMARY:Biology',
    'DTSTART;TZID=America/Los_Angeles:20260907T090000',
    'DTEND;TZID=America/Los_Angeles:20260907T095000',
    'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270601T000000Z',
    'EXDATE;TZID=America/Los_Angeles:20261223T090000',
    'END:VEVENT',
    // Monday Dec 21's Biology moved to 1:00 PM.
    'BEGIN:VEVENT',
    'UID:bio',
    'RECURRENCE-ID;TZID=America/Los_Angeles:20261221T090000',
    'SUMMARY:Biology (moved)',
    'DTSTART;TZID=America/Los_Angeles:20261221T130000',
    'DTEND;TZID=America/Los_Angeles:20261221T135000',
    'END:VEVENT',
    // A day off, all day, and a club meeting in UTC with a folded, escaped name.
    'BEGIN:VEVENT',
    'UID:break',
    'SUMMARY:No school',
    'DTSTART;VALUE=DATE:20261228',
    'DTEND;VALUE=DATE:20261229',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:club',
    'SUMMARY:Robotics\\, room 2',
    ' 14',
    'DTSTART:20261228T230000Z',
    'DTEND:20261229T000000Z',
    'END:VEVENT',
    // Outlook's Windows zone name.
    'BEGIN:VEVENT',
    'UID:dentist',
    'SUMMARY:Dentist',
    'DTSTART;TZID=Eastern Standard Time:20261229T120000',
    'DTEND;TZID=Eastern Standard Time:20261229T130000',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
  const pacific = (y: number, m: number, d: number, h: number, mi = 0) => Date.UTC(y, m - 1, d, h + 8, mi)
  const week = (from: number, to: number) => eventsFromIcs(ics, from, to, 'link').map(one => [one.title, one.start, one.allDay, one.calendar])
  // Monday Dec 21 (moved), Wednesday Dec 23 skipped.
  expect(week(pacific(2026, 12, 21, 0), pacific(2026, 12, 24, 0))).toEqual([['Biology (moved)', pacific(2026, 12, 21, 13), false, 'School']])
  // Monday Dec 28: the class, the day off and the club (3 PM Pacific).
  const monday = eventsFromIcs(ics, pacific(2026, 12, 28, 0), pacific(2026, 12, 29, 0), 'link')
  expect(monday.map(one => one.title).sort()).toEqual(['Biology', 'No school', 'Robotics, room 214'])
  expect(monday.find(one => one.title === 'Biology')?.start).toBe(pacific(2026, 12, 28, 9))
  expect(monday.find(one => one.title === 'Robotics, room 214')?.start).toBe(Date.UTC(2026, 11, 28, 23))
  expect(monday.find(one => one.title === 'No school')?.allDay).toBe(true)
  // Noon Eastern is 9 AM Pacific.
  expect(eventsFromIcs(ics, pacific(2026, 12, 29, 0), pacific(2026, 12, 30, 0), 'link').find(one => one.title === 'Dentist')?.start).toBe(pacific(2026, 12, 29, 9))
  // Pasted links: webcal is https; anything else is refused; the list shows only a little.
  expect(linkOf('webcal://p12-caldav.icloud.com/published/2/abc')).toBe('https://p12-caldav.icloud.com/published/2/abc')
  expect([linkOf('not a link'), linkOf('http://example.com/a.ics')]).toEqual([undefined, undefined])
  expect(linkLabel('https://calendar.google.com/calendar/ical/x/private-abcdef123456/basic.ics')).toBe('calendar.google.com …ic.ics')
})

test('Today lets you turn each Mac calendar off, and remembers it', async ($, on) => {
  const { calendar, clock, extra } = world(on)
  const noon = new Date(10000)
  noon.setHours(12, 0, 0, 0)
  if (noon.getTime() < 10000) noon.setDate(noon.getDate() + 1)
  await clock.advance(noon.getTime() - 10000)
  const at = (minutes: number) => noon.getTime() + minutes * 60000
  calendar.stdout = JSON.stringify({
    access: 'ok',
    calendars: [
      { id: 'home', name: 'Home', account: 'iCloud' },
      { id: 'plan', name: 'Planner', account: 'iCloud' },
      { id: 'fam1', name: 'Family', account: 'iCloud' },
      { id: 'fam2', name: 'Family', account: 'Google' },
    ],
    events: [
      { title: 'Biology', start: at(25), end: at(85), allDay: false, calendar: 'Home', calendarId: 'home' },
      { title: 'Focus block', start: at(10), end: at(20), allDay: false, calendar: 'Planner', calendarId: 'plan' },
    ],
  })
  await started($, on)
  await clock.advance(5000)
  const ui = await $.ui.mount(BAR)
  expect((await ui.find({ key: 'next-event' }))?.text).toBe('Focus block in 10 min')
  await ui.press({ key: 'tab-today' })
  let drawn = JSON.stringify(await ui.drawn())
  // Folded up at first: just a count.
  expect([drawn.includes('Calendars on this Mac (4 of 4 shown)'), drawn.includes('calendar-flip-plan')]).toEqual([true, false])
  await ui.press({ key: 'calendars-toggle' })
  drawn = JSON.stringify(await ui.drawn())
  // Two named Family: each says which account.
  expect([drawn.includes('Family · iCloud'), drawn.includes('Family · Google'), drawn.includes('Planner · ')]).toEqual([true, true, false])
  await ui.press({ key: 'calendar-flip-plan' })
  expect(JSON.parse(extra['cozy-claude-hidden-calendars.json']?.text ?? '[]')).toEqual(['plan'])
  drawn = JSON.stringify(await ui.drawn())
  expect([drawn.includes('Focus block'), drawn.includes('Biology'), drawn.includes('(3 of 4 shown)')]).toEqual([false, true, true])
  // Still off after the next read of the Mac.
  await clock.advance(5 * 60000)
  expect(JSON.stringify(await ui.drawn()).includes('Focus block')).toBe(false)
  await ui.press({ key: 'tab-today' })
  expect((await ui.find({ key: 'next-event' }))?.text).toBe('Biology in 20 min')
  // And back on.
  await ui.press({ key: 'tab-today' })
  await ui.press({ key: 'calendar-flip-plan' })
  expect(JSON.parse(extra['cozy-claude-hidden-calendars.json']?.text ?? '[]')).toEqual([])
  expect(JSON.stringify(await ui.drawn()).includes('Focus block')).toBe(true)
  await ui.unmount()
})

test('on Windows, Today has no Mac calendar list and links still work', async ($, on) => {
  const { calendar, clock, extra } = world(on)
  calendar.isMac = false
  const noon = new Date(10000)
  noon.setHours(12, 0, 0, 0)
  if (noon.getTime() < 10000) noon.setDate(noon.getDate() + 1)
  await clock.advance(noon.getTime() - 10000)
  const stamp = (at: number) => new Date(at).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  calendar.ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Chemistry', `DTSTART:${stamp(noon.getTime() + 40 * 60000)}`, `DTEND:${stamp(noon.getTime() + 90 * 60000)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  await started($, on)
  await clock.advance(10)
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-today' })
  expect((await ui.find({ key: 'calendars-toggle' })) === undefined).toBe(true)
  await ui.input({ key: 'calendar-link-0', text: 'https://calendar.example.com/private-abc123/basic.ics' })
  const drawn = JSON.stringify(await ui.drawn())
  expect([drawn.includes('Chemistry'), drawn.includes('Calendars on this Mac')]).toEqual([true, false])
  expect(extra['cozy-claude-hidden-calendars.json']?.text).toBe(undefined)
  await ui.unmount()
})

test('without a Mac calendar, pasted calendar links fill the Today tab', async ($, on) => {
  const { calendar, clock, extra } = world(on)
  calendar.isMac = false
  const noon = new Date(10000)
  noon.setHours(12, 0, 0, 0)
  if (noon.getTime() < 10000) noon.setDate(noon.getDate() + 1)
  await clock.advance(noon.getTime() - 10000)
  const stamp = (at: number) => new Date(at).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  calendar.ics = ['BEGIN:VCALENDAR', 'X-WR-CALNAME:School', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Chemistry', `DTSTART:${stamp(noon.getTime() + 40 * 60000)}`, `DTEND:${stamp(noon.getTime() + 90 * 60000)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  await started($, on)
  await clock.advance(10)
  const ui = await $.ui.mount(BAR)
  await ui.press({ key: 'tab-today' })
  expect(JSON.stringify(await ui.drawn()).includes('Add your calendar')).toBe(true)
  // A wrong one is refused with a reason.
  await ui.input({ key: 'calendar-link-0', text: 'my calendar' })
  expect(JSON.stringify(await ui.drawn()).includes("doesn't look like a calendar link")).toBe(true)
  await ui.input({ key: 'calendar-link-0', text: 'webcal://calendar.example.com/private-abc123/basic.ics' })
  expect(JSON.parse(extra['cozy-claude-calendars.json']?.text ?? '[]')).toEqual(['https://calendar.example.com/private-abc123/basic.ics'])
  const drawn = JSON.stringify(await ui.drawn())
  expect([drawn.includes('Chemistry'), drawn.includes('calendar.example.com …ic.ics'), drawn.includes('private-abc123')]).toEqual([true, true, false])
  await ui.press({ key: 'tab-today' })
  expect((await ui.find({ key: 'next-event' }))?.text).toBe('Chemistry in 40 min')
  await ui.press({ key: 'tab-today' })
  await ui.press({ key: 'link-remove-0' })
  expect(JSON.parse(extra['cozy-claude-calendars.json']?.text ?? '[]')).toEqual([])
  expect(JSON.stringify(await ui.drawn()).includes('Chemistry')).toBe(false)
  await ui.unmount()
})
