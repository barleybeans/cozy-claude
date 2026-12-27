import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { wasKept } from './archive.ts'

// The app's archive tool and the bottom of the prompt chain, as the engine would answer.
const world = (on: On, reply: { text: string; isError?: boolean } | 'throws') => {
  const calls: Array<{ server: string; tool: string; args: Record<string, unknown> }> = []
  const entered: Array<{ text: string; context?: readonly string[] }> = []
  on('mcp.call', (_, e: any) => {
    calls.push({ server: e.server, tool: e.tool, args: e.args })
    if (reply === 'throws') throw new Error('no such server')

    return { value: { content: [{ type: 'text' as const, text: reply.text }], isError: reply.isError ?? false } }
  })
  on('prompt.submit', (_, e: any) => {
    entered.push({ text: e.text, context: e.context })

    return { text: e.text }
  })

  return { calls, entered }
}

const send = ($: any, text: string, kind = 'composer') => $.prompt.submit({ text, origin: { kind } })

test('archivesession alone archives the session, and Claude is not asked', async ($, on) => {
  const { calls, entered } = world(on, { text: 'Archived the session.' })
  const result = await send($, 'archivesession')

  expect(calls).toEqual([
    { server: 'ccd_session_mgmt', tool: 'archive_session', args: { session_id: 'self', reason: 'You typed archivesession' } },
  ])
  expect(result).toEqual({ drop: 'Archiving this session.' })
  expect(entered).toEqual([])
})

test('spaces and capitals still count; from the desktop app and the phone too', async ($, on) => {
  const { calls, entered } = world(on, { text: 'Archived.' })
  await send($, '  ArchiveSession \n', 'sdk')
  await send($, 'ARCHIVESESSION', 'bridge')

  expect(calls.length).toBe(2)
  expect(entered).toEqual([])
})

test('any other message goes to Claude as usual', async ($, on) => {
  const { calls, entered } = world(on, { text: 'Archived.' })
  await send($, 'archivesession please')
  await send($, 'how do I archivesession?')
  await send($, 'archive session')

  expect(calls).toEqual([])
  expect(entered.map(one => one.text)).toEqual(['archivesession please', 'how do I archivesession?', 'archive session'])
})

test('a message from another session or a timer does not archive', async ($, on) => {
  const { calls, entered } = world(on, { text: 'Archived.' })
  await send($, 'archivesession', 'peer')
  await send($, 'archivesession', 'scheduled-trigger')

  expect(calls).toEqual([])
  expect(entered.length).toBe(2)
})

test('if the app keeps the session, Claude is asked to archive it', async ($, on) => {
  const { entered } = world(on, { text: 'Not archived: the session is open on screen.' })
  await send($, 'archivesession')

  expect(entered.length).toBe(1)
  const told = entered[0]!.context?.join('\n') ?? ''
  expect(told.includes('mcp__ccd_session_mgmt__archive_session')).toBe(true)
  expect(told.includes('open on screen')).toBe(true)
})

test('if the archive tool fails or is missing, Claude is asked instead', async ($, on) => {
  const failed = world(on, { text: 'Something went wrong', isError: true })
  await send($, 'archivesession')
  expect(failed.entered.length).toBe(1)
})

test('if the archive tool throws, Claude is asked instead', async ($, on) => {
  const { entered } = world(on, 'throws')
  await send($, 'archivesession')

  expect(entered.length).toBe(1)
  expect(entered[0]!.context?.join('\n').includes('mcp__ccd_session_mgmt__archive_session')).toBe(true)
})

test('telling a kept session from an archived one', () => {
  expect(wasKept('Not archived: the session is open on screen.')).toBe(true)
  expect(wasKept("This session can't be archived while it is pinned.")).toBe(true)
  expect(wasKept('The user declined.')).toBe(true)
  expect(wasKept('Archived the session.')).toBe(false)
  expect(wasKept('Archived. Its worktree was kept.')).toBe(false)
})

const run = ($: any) => $.command.run({ command: 'archivesession', args: '', origin: { kind: 'composer' } })

test('/archivesession archives the session, and Claude is not asked', async ($, on) => {
  on('command.register', (_, e: any) => ({ value: { command: e.name } }))
  mock.clock(on, { now: 10000 })
  const { calls, entered } = world(on, { text: 'Archived the session.' })
  const result = await run($)

  expect(calls).toEqual([
    { server: 'ccd_session_mgmt', tool: 'archive_session', args: { session_id: 'self', reason: 'You typed archivesession' } },
  ])
  expect(result.text).toBe('Archiving this session.')
  expect(entered).toEqual([])
})

test('if the app keeps the session, /archivesession asks Claude to archive it', async ($, on) => {
  on('command.register', (_, e: any) => ({ value: { command: e.name } }))
  const clock = mock.clock(on, { now: 10000 })
  const { entered } = world(on, { text: 'Not archived: the session is open on screen.' })
  const result = await run($)

  expect(result.text).toBe("The app didn't archive this session straight away, so Claude will.")
  expect(entered).toEqual([])
  await clock.advance(10)
  expect(entered.length).toBe(1)
  expect(entered[0]!.text.includes('mcp__ccd_session_mgmt__archive_session')).toBe(true)
})
