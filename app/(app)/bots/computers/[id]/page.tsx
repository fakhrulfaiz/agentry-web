import { requirePageSession } from '@/server/require-auth'
import { BotPageFrame } from '@/ui/bots/BotPageFrame'
import { EnvironmentDetail } from '@/ui/sandboxes/EnvironmentDetail'

export const dynamic = 'force-dynamic'

export default async function BotComputerRoute({ params }: { params: Promise<{ id: string }> }) {
  await requirePageSession()
  const { id } = await params
  return <BotPageFrame><EnvironmentDetail environmentId={id} /></BotPageFrame>
}
