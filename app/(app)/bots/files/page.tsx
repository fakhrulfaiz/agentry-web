import { requirePageSession } from '@/server/require-auth'
import { BotPageFrame } from '@/ui/bots/BotPageFrame'
import { ArtifactsPage } from '@/ui/artifacts/ArtifactsPage'

export const dynamic = 'force-dynamic'

/** Bot mode's Files: the Artifacts page, narrowed to files from bot chats. */
export default async function BotFilesRoute() {
  await requirePageSession()
  return <BotPageFrame><ArtifactsPage /></BotPageFrame>
}
