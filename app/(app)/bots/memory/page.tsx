import { requirePageSession } from '@/server/require-auth'
import { BotPageFrame } from '@/ui/bots/BotPageFrame'
import { MemoryPage } from '@/ui/memory/MemoryPage'

export const dynamic = 'force-dynamic'

/** Bot mode's Memory: what the bots remember. */
export default async function BotMemoryRoute() {
  await requirePageSession()
  return <BotPageFrame><MemoryPage /></BotPageFrame>
}
