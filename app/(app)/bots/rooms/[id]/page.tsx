import { requirePageSession } from '@/server/require-auth'
import { BotRoom } from '@/ui/bots/BotRoom'

export const dynamic = 'force-dynamic'

export default async function BotRoomRoute({ params }: { params: Promise<{ id: string }> }) {
  await requirePageSession()
  const { id } = await params
  return <BotRoom roomId={id} />
}
