import { requirePageSession } from '@/server/require-auth'
import { SharedWindowPage } from '@/ui/computers/SharedWindowPage'

export const dynamic = 'force-dynamic'

/** One of the person's own computers: the windows it shares, live. */
export default async function OwnComputerRoute({ params }: { params: Promise<{ id: string }> }) {
  await requirePageSession()
  const { id } = await params
  return <SharedWindowPage computerId={id} />
}
