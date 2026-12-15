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
export default async function BotSkillRoute({ params, searchParams }: { params: Promise<{ name: string }>; searchParams: Promise<{ environment?: string | string[] }> }) {
  await requirePageSession()
  const { name } = await params
  const { environment } = await searchParams
  const environmentId = typeof environment === 'string' && /^env_[A-Za-z0-9_-]+$/u.test(environment) ? environment : undefined
  return <BotPageFrame scoped={false}><SkillPage name={decode(name)} environmentId={environmentId} /></BotPageFrame>
}
