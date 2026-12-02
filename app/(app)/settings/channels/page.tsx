import { VStack } from '@astryxdesign/core/VStack'
import { getConfig } from '@/config/env'
import { requirePageSession } from '@/server/require-auth'
import { ChannelsPage } from '@/ui/settings/ChannelsPage'
import { SettingsNav } from '@/ui/settings/SettingsNav'
import { TopBar } from '@/ui/shell/TopBar'

export const dynamic = 'force-dynamic'

export default async function SettingsChannelsPage() {
  const { identity } = await requirePageSession()
  // API-key sessions do not reliably include the key's roles in the web session.
  // Show the controls in this mode; the API still enforces agentry-admin on writes.
  const canConfigure = getConfig().auth === 'apikey' || identity.roles.includes('agentry-admin')
  return (
    <VStack>
      <TopBar title="Settings" />
      <SettingsNav />
      <ChannelsPage isAdmin={canConfigure} />
    </VStack>
  )
}
