import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { loadFeatures } from '@/server/features'
import { NewChat } from '@/ui/chat/NewChat'

export const dynamic = 'force-dynamic'

export default async function Home() {
  // A person who chose to show only bots starts on the bots.
  if (!(await loadFeatures()).chat) redirect('/bots')
  return (
    <Suspense>
      <NewChat />
    </Suspense>
  )
}
