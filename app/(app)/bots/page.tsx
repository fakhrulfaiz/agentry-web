import { requirePageSession } from '@/server/require-auth'
import { BotsPage } from '@/ui/bots/BotsPage'

export const dynamic = 'force-dynamic'

export default async function BotsRoute() {
  await requirePageSession()
  return <BotsPage />
}
