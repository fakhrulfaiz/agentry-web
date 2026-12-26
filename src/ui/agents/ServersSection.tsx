'use client'

/** Which of the owner's MCP servers and add-ons an agent or bot uses: a switch each. Nothing shows while there are none. */
import { Switch } from '@astryxdesign/core/Switch'
import { useRegistry } from '@/connectors/use-registry'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { transportWhere } from './McpServersSection'

export function ServersSection({ value, onChange, hasAddonsByDefault = false }: {
  /** Ids in use; `null` when nothing was picked yet. */
  value: string[] | null
  onChange(next: string[]): void
  /** Agentry uses every add-on until something is picked. */
  hasAddonsByDefault?: boolean
}) {
  // Without the list there is nothing to switch; what is stored stays as it is.
  const { servers } = useRegistry()
  const used = value ?? (hasAddonsByDefault ? servers.filter((one) => one.addon_id !== undefined).map((one) => one.id) : [])
  if (servers.length === 0) return null
  return (
    <SettingList label="MCP servers and add-ons">
      {servers.map((one) => (
        <SettingRow
          key={one.id}
          title={one.server_label}
          description={one.off ? 'Off on the Plugins page' : one.addon_id !== undefined ? 'Add-on' : transportWhere(one.transport)}
          control={<Switch label={one.server_label} isLabelHidden value={used.includes(one.id)} onChange={(on) => onChange(on ? [...used, one.id] : used.filter((id) => id !== one.id))} />}
        />
      ))}
    </SettingList>
  )
}
