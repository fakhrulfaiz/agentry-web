import { requirePageSession } from '@/server/require-auth'
import { WorkflowEditor } from '@/ui/workflows/WorkflowEditor'

export const dynamic = 'force-dynamic'

export default async function Workflow({ params }: { params: Promise<{ id: string }> }) {
  await requirePageSession()
  const { id } = await params
  return <WorkflowEditor id={id} />
}
