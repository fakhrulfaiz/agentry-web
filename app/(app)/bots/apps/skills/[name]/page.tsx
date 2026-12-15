import { requirePageSession } from '@/server/require-auth'
import { BotPageFrame } from '@/ui/bots/BotPageFrame'
import { SkillPage } from '@/ui/plugins/SkillPage'

export const dynamic = 'force-dynamic'

function decode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** Bot mode's skill page: the same page as Plugins, inside the Bot frame; its links stay under Apps. */
export default async function BotSkillRoute({ params }: { params: Promise<{ name: string }> }) {
  await requirePageSession()
  const { name } = await params
  return <BotPageFrame scoped={false}><SkillPage name={decode(name)} /></BotPageFrame>
}
