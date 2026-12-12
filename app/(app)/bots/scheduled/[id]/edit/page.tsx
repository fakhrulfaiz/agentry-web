import { requirePageSession } from '@/server/require-auth'
import { BotPageFrame } from '@/ui/bots/BotPageFrame'
import { ScheduleDetail } from '@/ui/scheduled/ScheduleDetail'

export const dynamic = 'force-dynamic'

export default async function BotRoutineEditRoute({ params }: { params: Promise<{ id: string }> }) {
  await requirePageSession()
  const { id } = await params
  return <BotPageFrame><ScheduleDetail id={id} initialEdit /></BotPageFrame>
}
