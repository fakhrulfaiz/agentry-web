/** Where the folded lines of taken-back messages go between a chat's rows. */
import type { StoredSessionItem } from '@/api/types'
import type { TakenGroup } from '@/chat/taken'
import type { ChatEntry } from './group-turns'
import type { TakenMessage } from './TakenBack'

/** The words of a taken-back stretch: the person's and the agent's messages. */
function messagesOf(items: readonly StoredSessionItem[]): TakenMessage[] {
  return items.flatMap((item): TakenMessage[] => {
    if (item.type !== 'message' || item.subagent_id !== undefined || item.parent_call_id !== undefined) return []
    const text = item.content.map((part) => ('text' in part ? part.text : '')).join('')
    const files = item.content.flatMap((part) => ('filename' in part ? [{ id: part.file_id, name: part.filename, bytes: part.bytes, mediaType: part.media_type }] : []))
    return text === '' && files.length === 0 ? [] : [{ id: item.id, role: item.role, text, ...(files.length ? { files } : {}) }]
  })
}

/** @returns by the index of the entry each line goes before; `entries.length` is the end. */
export function takenLines(taken: readonly TakenGroup<StoredSessionItem>[], log: readonly StoredSessionItem[], entries: readonly ChatEntry[]): Map<number, Array<{ key: string; messages: TakenMessage[] }>> {
  const out = new Map<number, Array<{ key: string; messages: TakenMessage[] }>>()
  if (taken.length === 0) return out
  const position = new Map(log.map((item, index) => [item.id, index]))
  for (const group of taken) {
    const after = group.after === null ? -1 : position.get(group.after) ?? -1
    // Before the first row of what came after it in the log; a message just sent is not in the log yet.
    const found = entries.findIndex((entry) => (entry.type === 'view' ? [entry.view] : entry.views).some((view) => (position.get(view.id) ?? (view.kind === 'user' && view.id.startsWith('local:') ? Infinity : -Infinity)) > after))
    const at = found === -1 ? entries.length : found
    out.set(at, [...(out.get(at) ?? []), { key: group.items[0]!.id, messages: messagesOf(group.items) }])
  }
  return out
}
