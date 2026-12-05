import { requirePageSession } from '@/server/require-auth'
import { UsagePage } from '@/ui/usage/UsagePage'

export const dynamic = 'force-dynamic'

export default async function UsageRoute() {
  await requirePageSession()
  return <UsagePage />
}
