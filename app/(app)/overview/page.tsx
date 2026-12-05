import { requirePageSession } from '@/server/require-auth'
import { OverviewPage } from '@/ui/overview/OverviewPage'

export const dynamic = 'force-dynamic'

export default async function OverviewRoute() {
  await requirePageSession()
  return <OverviewPage />
}
