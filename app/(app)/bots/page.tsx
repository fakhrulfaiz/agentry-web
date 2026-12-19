import { requirePageSession } from '@/server/require-auth'
import { BotDock } from '@/ui/bots/BotDock'
import { OverviewPage } from '@/ui/bots/overview/OverviewPage'

export const dynamic = 'force-dynamic'

export default async function BotsRoute() {
  await requirePageSession()
  return <BotDock scrollContent><OverviewPage /></BotDock>
}
