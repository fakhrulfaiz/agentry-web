import { redirect } from 'next/navigation'

/** The Overview is Bot mode's first page; the query (`?settings=`) goes along. */
export default async function OverviewRoute({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(await searchParams)) if (typeof value === 'string') query.set(name, value)
  redirect(query.size === 0 ? '/bots' : `/bots?${query.toString()}`)
}
