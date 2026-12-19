import { requirePageSession } from '@/server/require-auth'
import { ChatKanban } from '@/ui/kanban/ChatKanban'

export const dynamic = 'force-dynamic'

export default async function Kanban() {
  await requirePageSession()
  return <ChatKanban />
}
