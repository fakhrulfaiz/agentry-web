import { BotPageFrame } from '@/ui/bots/BotPageFrame'
import { PluginsView } from '@/ui/plugins/PluginsView'

export const dynamic = 'force-dynamic'

/** Bot mode's Apps: the same connectors, skills and app tools as Plugins. */
export default function BotAppsRoute({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  return <BotPageFrame scoped={false}><PluginsView searchParams={searchParams} title="Apps" /></BotPageFrame>
}
