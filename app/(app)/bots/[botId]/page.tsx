import { requirePageSession } from '@/server/require-auth'
import { BotChat } from '@/ui/bots/BotChat'

export const dynamic = 'force-dynamic'

export default async function BotChatRoute({ params }: { params: Promise<{ botId: string }> }) {
  await requirePageSession()
  const { botId } = await params
  return <BotChat botId={botId} />
}
