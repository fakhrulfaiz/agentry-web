import { requirePageSession } from '@/server/require-auth'
import { KanbanPage } from '@/ui/kanban/KanbanPage'

export const dynamic = 'force-dynamic'

export default async function Kanban() {
  await requirePageSession()
  return <KanbanPage />
}
