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

export default async function SkillRoute({ params, searchParams }: { params: Promise<{ name: string }>; searchParams: Promise<{ environment?: string | string[] }> }) {
  await requirePageSession()
  const { name } = await params
  const { environment } = await searchParams
  const environmentId = typeof environment === 'string' && /^env_[A-Za-z0-9_-]+$/u.test(environment) ? environment : undefined
  return <SkillPage name={decode(name)} environmentId={environmentId} />
}
