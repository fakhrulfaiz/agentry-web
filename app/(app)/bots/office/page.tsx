import { requirePageSession } from '@/server/require-auth'
import { BotsOfficePage } from '@/ui/bots/BotsOfficePage'

export const dynamic = 'force-dynamic'

export default async function BotsOfficeRoute() {
  await requirePageSession()
  return <BotsOfficePage />
}
