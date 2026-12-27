import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { loadFeatures } from '@/server/features'

export const dynamic = 'force-dynamic'

/** Every bot page is a 404 when the API has bots off; the same list the shell reads, per request. */
export default async function BotsLayout({ children }: { children: ReactNode }) {
  if (!(await loadFeatures()).bots) notFound()
  return children
}
