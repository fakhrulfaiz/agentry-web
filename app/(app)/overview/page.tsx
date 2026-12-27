import { redirect } from 'next/navigation'
import { loadFeatures } from '@/server/features'

/** The Overview is Bot mode's first page (the new chat page when bots is off); the query (`?settings=`) goes along. */
export default async function OverviewRoute({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await loadFeatures()).bots) redirect('/')
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(await searchParams)) if (typeof value === 'string') query.set(name, value)
  redirect(query.size === 0 ? '/bots' : `/bots?${query.toString()}`)
}
