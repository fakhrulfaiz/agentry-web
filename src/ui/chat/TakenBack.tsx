'use client'

/** One quiet line where messages were taken back ("3 messages taken back"); it opens to read them, with nothing to do. */
import { ChatMessage, ChatMessageBubble } from '@astryxdesign/core/Chat'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import type { UserFile } from '@/chat/attachments'
import { Markdown } from './Markdown'
import { MessageFiles } from './MessageFiles'

export interface TakenMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  files?: UserFile[] | undefined
}

const styles = stylex.create({
  userText: { whiteSpace: 'pre-wrap' },
  // Grey, so that it is not read as part of the chat.
  words: { opacity: 0.6 },
})

export function TakenBack({ messages }: { messages: TakenMessage[] }) {
  if (messages.length === 0) return null
  const label = `${String(messages.length)} ${messages.length === 1 ? 'message' : 'messages'} taken back`
  return (
    <VStack data-testid="taken-back">
      <Collapsible chevronPosition="start" defaultIsOpen={false} trigger={<Text type="supporting" color="secondary">{label}</Text>}>
        <VStack gap={2} xstyle={styles.words}>
          {messages.map((message) => (
            <ChatMessage key={message.id} sender={message.role} name="">
              <ChatMessageBubble {...(message.role === 'assistant' ? { variant: 'ghost' as const, width: '100%' } : {})}>
                {message.files && <MessageFiles files={message.files} />}
                {message.role === 'assistant' ? <Markdown text={message.text} /> : message.text && <Text xstyle={styles.userText}>{message.text}</Text>}
              </ChatMessageBubble>
            </ChatMessage>
          ))}
        </VStack>
      </Collapsible>
    </VStack>
  )
}
