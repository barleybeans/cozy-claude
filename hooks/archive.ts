import type { EngineInterface, McpToolResult, PromptSubmitInput } from 'claude-code'

/** Type just this word, or run /archivesession, to archive the session you are in. */
export const ARCHIVE_WORD = 'archivesession'

// Sent by you (in the app, a terminal or from your phone), not by a helper,
// a timer or another session.
const BY_YOU = new Set(['composer', 'bridge', 'sdk'])

export const isArchiveAsk = (e: PromptSubmitInput): boolean =>
  e.command === undefined &&
  e.isMeta === undefined &&
  (e.attachments?.length ?? 0) === 0 &&
  BY_YOU.has(e.origin.kind) &&
  e.text.trim().toLowerCase() === ARCHIVE_WORD

const replyOf = (result: McpToolResult): string =>
  result.content
    .map(block => (block.type === 'text' ? block.text : ''))
    .join(' ')
    .trim()

// The app answers without an error but says so when it keeps the session.
export const wasKept = (reply: string): boolean =>
  /\b(not|wasn't|isn't|won't|cannot|can't) (be )?archived\b|\b(refused|declined|denied)\b/i.test(reply)

// What Claude reads if the app would not archive the session straight away.
export const askClaude = (why: string): string =>
  [
    `The user asked to archive this session (they typed "${ARCHIVE_WORD}" or ran /${ARCHIVE_WORD}): do it now, with no other reply.`,
    'Call mcp__ccd_session_mgmt__archive_session with session_id "self" and reason "You typed archivesession".',
    'If the app does not archive it, call mcp__ccd_turn__wrap_up with a one-line recap, ask "Archive this session?" and the archive action as the only button.',
    why === '' ? '' : `Cozy Claude tried first and the app said: ${why}`,
  ]
    .filter(line => line !== '')
    .join('\n')

/**
 * Asks the app to archive this session. Resolves to nothing when it did, or
 * to what the app said when it didn't, so Claude can be asked instead.
 */
export async function tryArchive($: EngineInterface): Promise<string | undefined> {
  try {
    const result = await $.mcp.call('ccd_session_mgmt', 'archive_session', {
      session_id: 'self',
      reason: 'You typed archivesession',
    })
    const reply = replyOf(result)

    return !result.isError && !wasKept(reply) ? undefined : reply
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}
