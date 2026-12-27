import { notFound } from 'next/navigation'
import { requirePageSession } from '@/server/require-auth'
import { ProjectPage } from '@/ui/projects/ProjectPage'

export const dynamic = 'force-dynamic'

export default async function ProjectRoute({ params }: { params: Promise<{ id: string }> }) {
  await requirePageSession()
  const { id } = await params
  if (!/^[A-Za-z0-9_-]+$/u.test(id)) notFound()
  return <ProjectPage key={id} projectId={id} />
}
