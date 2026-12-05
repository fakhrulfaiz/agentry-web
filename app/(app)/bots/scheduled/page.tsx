import { requirePageSession } from '@/server/require-auth'
import { BotPageFrame } from '@/ui/bots/BotPageFrame'
import { ScheduledPage } from '@/ui/scheduled/ScheduledPage'

export const dynamic = 'force-dynamic'

/** Bot mode's Routines: scheduled tasks that run a bot. */
export default async function BotRoutinesRoute() {
  await requirePageSession()
  return <BotPageFrame><ScheduledPage /></BotPageFrame>
}
