'use client'

/**
 * The row that says Agentry is working while nothing of the reply is visible
 * yet: the history is still loading, the message is being queued, or the model
 * is thinking before its first text (or reasoning / tool) arrives.
 */
import { ChatMessage, ChatMessageBubble } from '@astryxdesign/core/Chat'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { ThinkingOrb } from 'thinking-orbs'
import './shimmer.css'

/** The line itself, for a reply that is already in its row. */
export function WorkingLine({ label }: { label: string }) {
  return (
    <HStack gap={2} vAlign="center">
      <ThinkingOrb state={label.startsWith('Starting') ? 'connecting' : 'working'} size={20} aria-hidden="true" />
      <span data-shimmer="text">
        <Text type="supporting">{label}</Text>
      </span>
    </HStack>
  )
}

export function Thinking({ label }: { label: string }) {
  return (
    <ChatMessage sender="assistant" name="" data-testid="thinking">
      <ChatMessageBubble variant="ghost" width="100%"><WorkingLine label={label} /></ChatMessageBubble>
    </ChatMessage>
  )
}
