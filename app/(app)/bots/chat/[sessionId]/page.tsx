import { Conversation } from '@/ui/chat/Conversation'

/** A chat that belongs to no bot room, such as a Kanban card's, opened without leaving Bot mode. */
export default async function BotModeConversationPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params
  return <Conversation key={sessionId} sessionId={sessionId} />
}
