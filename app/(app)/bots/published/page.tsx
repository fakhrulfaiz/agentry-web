import { requirePageSession } from '@/server/require-auth'
import { BotPageFrame } from '@/ui/bots/BotPageFrame'
import { PublishedPage } from '@/ui/published/PublishedPage'

export const dynamic = 'force-dynamic'

/** Bot mode's Published: the same page, narrowed to sites bots published. */
export default async function BotPublishedRoute() {
  await requirePageSession()
  return <BotPageFrame><PublishedPage /></BotPageFrame>
}
