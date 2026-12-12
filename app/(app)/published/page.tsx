import { requirePageSession } from '@/server/require-auth'
import { PublishedPage } from '@/ui/published/PublishedPage'

export const dynamic = 'force-dynamic'

export default async function PublishedRoute() {
  await requirePageSession()
  return <PublishedPage />
}
