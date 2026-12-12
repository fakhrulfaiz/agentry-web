import { requirePageSession } from '@/server/require-auth'
import { MemoryPage } from '@/ui/memory/MemoryPage'

export const dynamic = 'force-dynamic'

export default async function MemoryRoute() {
  await requirePageSession()
  return <MemoryPage />
}
