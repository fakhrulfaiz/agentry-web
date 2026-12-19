import { requirePageSession } from '@/server/require-auth'
import { WorkflowsPage } from '@/ui/workflows/WorkflowsPage'

export const dynamic = 'force-dynamic'

export default async function Workflows() {
  await requirePageSession()
  return <WorkflowsPage />
}
