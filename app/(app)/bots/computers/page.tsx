import { requirePageSession } from '@/server/require-auth'
import { BotPageFrame } from '@/ui/bots/BotPageFrame'
import { SandboxesPage } from '@/ui/sandboxes/SandboxesPage'

export const dynamic = 'force-dynamic'

/** Bot mode's Computers: the Sandboxes page with the bots' computers first. */
export default async function BotComputersRoute() {
  await requirePageSession()
  return <BotPageFrame><SandboxesPage /></BotPageFrame>
}
