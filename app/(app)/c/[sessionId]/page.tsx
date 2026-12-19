import { Conversation } from '@/ui/chat/Conversation'

export default async function ConversationPage({ params, searchParams }: { params: Promise<{ sessionId: string }>; searchParams: Promise<{ focus?: string; app?: string; file?: string }> }) {
  const { sessionId } = await params
  // A new key per session, so switching chats starts from a clean state.
  const { focus, app, file } = await searchParams
  return <Conversation key={sessionId} sessionId={sessionId} canvasFocus={focus === 'canvas'} {...(app === undefined ? {} : { canvasApp: app })} {...(file === undefined ? {} : { canvasFile: file })} />
}
