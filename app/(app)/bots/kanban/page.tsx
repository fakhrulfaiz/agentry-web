import { requirePageSession } from '@/server/require-auth'
import { BotPageFrame } from '@/ui/bots/BotPageFrame'
import { KanbanPage } from '@/ui/kanban/KanbanPage'

export const dynamic = 'force-dynamic'

/** Bot mode's Kanban: cards assigned to bots. */
export default async function BotKanbanRoute() {
  await requirePageSession()
  return <BotPageFrame><KanbanPage /></BotPageFrame>
}
