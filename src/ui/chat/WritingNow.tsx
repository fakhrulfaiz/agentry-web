'use client'

/** What the agent of a chat (Claude Code) writes and does right now, before that is saved as a step: its words so far, then the step it is on. */
import { ChatMessage, ChatMessageBubble } from '@astryxdesign/core/Chat'
import type { Writing } from '@/chat/reducer'
import { toolWords } from '@/chat/tool-words'
import { stepTold } from './group-turns'
import { Markdown } from './Markdown'
import { Thinking } from './Thinking'

/** "Edit a file…" while the call itself is still being written; that can take long for a big file. */
export function writingLabel({ text, doing }: Writing): string {
  if (doing?.kind === 'tool') {
    const words = toolWords(doing.name, undefined)
    return words.kind === 'plan' ? 'Updating the to-do list…' : `${words.bar(1)}…`
  }
  const step = doing?.kind === 'thinking' ? stepTold(doing.line ?? '') : undefined
  if (step !== undefined) return step
  return doing?.kind === 'thinking' || text === '' ? 'Thinking…' : 'Writing…'
}

export function WritingNow({ writing, hasLine = true }: { writing: Writing; /** Whether nothing else on the screen says that it works. */ hasLine?: boolean }) {
  return (
    <>
      {writing.text !== '' && (
        <ChatMessage sender="assistant" name="" data-testid="writing">
          <ChatMessageBubble variant="ghost" width="100%"><Markdown text={writing.text} isStreaming /></ChatMessageBubble>
        </ChatMessage>
      )}
      {hasLine && (writing.text === '' || writing.doing !== undefined) && <Thinking label={writingLabel(writing)} />}
    </>
  )
}
