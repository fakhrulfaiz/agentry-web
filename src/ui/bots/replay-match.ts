/**
 * Which finished turn a replay belongs to. Room lines carry the session but not the turn, so a replay goes to the
 * first bot reply in its session that was written after the recording started and before the next replay in that
 * session began (a reply is written when its turn ends, just after the recording stops). Each reply gets one.
 */
import type { BotReplay, RoomMessage } from '@/api/types'

/** A line id mapped to the replay of the turn it ends. */
export function matchReplays(lines: readonly RoomMessage[], replays: readonly BotReplay[]): Map<string, BotReplay> {
  const result = new Map<string, BotReplay>()
  const bySession = new Map<string, BotReplay[]>()
  for (const replay of [...replays].sort((a, b) => a.started_at - b.started_at)) {
    bySession.set(replay.session_id, [...(bySession.get(replay.session_id) ?? []), replay])
  }
  const replies = lines.filter((line) => line.role === 'assistant' && 'bot_id' in line.author && line.session_id !== null && line.created_at !== '')
  for (const [sessionId, list] of bySession) {
    const mine = replies.filter((line) => line.session_id === sessionId).sort((a, b) => a.created_at.localeCompare(b.created_at))
    list.forEach((replay, index) => {
      const start = replay.started_at * 1000 - 2000
      const next = list[index + 1]
      const end = next === undefined ? Infinity : next.started_at * 1000
      const line = mine.find((candidate) => {
        const at = Date.parse(candidate.created_at)
        return at >= start && at < end && !result.has(candidate.id)
      })
      if (line !== undefined) result.set(line.id, replay)
    })
  }
  return result
}
