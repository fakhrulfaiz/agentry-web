import { requirePageSession } from '@/server/require-auth'
import { BotPageFrame } from '@/ui/bots/BotPageFrame'
import { BotsPublished } from '@/ui/bots/BotsPublished'

export const dynamic = 'force-dynamic'

/** Bot mode's Published: the same page, narrowed to sites bots published. */
export default async function BotPublishedRoute() {
  await requirePageSession()
  return <BotPageFrame><BotsPublished /></BotPageFrame>
}
