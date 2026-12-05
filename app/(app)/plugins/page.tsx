import { PluginsView } from '@/ui/plugins/PluginsView'

export const dynamic = 'force-dynamic'

export default function Plugins({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  return <PluginsView searchParams={searchParams} />
}
