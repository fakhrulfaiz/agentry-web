import { requirePageSession } from '@/server/require-auth'
import { SkillPage } from '@/ui/plugins/SkillPage'

export const dynamic = 'force-dynamic'

function decode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export default async function SkillRoute({ params }: { params: Promise<{ name: string }> }) {
  await requirePageSession()
  const { name } = await params
  return <SkillPage name={decode(name)} />
}
