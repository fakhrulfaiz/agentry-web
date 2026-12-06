'use client'

/**
 * Tool groups as rows: each group's name, plain-words help with its token cost, and Loaded / Off. When the
 * agent follows a preset, each row says "from preset" or "changed" and Reset to preset undoes the changes.
 * Generic: agents and bots both use it; it knows only groups, modes and a base to compare with.
 */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { changedGroups, effectiveModes, loadedTokens, tokenWords, withMode, type SimpleMode } from '@/agents/capabilities'
import type { ToolGroupInfo, ToolGroupModes } from '@/api/types'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

export function CapabilitiesBlock({ groups, base, overrides, baseName, onChange }: {
  groups: ToolGroupInfo[]
  /** The mode each group has before this agent's own changes. */
  base: Record<string, SimpleMode>
  overrides: ToolGroupModes
  /** The preset's name; absent when the agent follows no preset (rows then carry no marks). */
  baseName?: string | null
  onChange(next: ToolGroupModes): void
}) {
  const modes = effectiveModes(base, overrides)
  const changed = changedGroups(base, overrides)
  return (
    <VStack gap={3}>
      <HStack gap={3} vAlign="center" wrap="wrap">
        <VStack gap={0.5}>
          <Text weight="medium">Capabilities</Text>
          <Text type="supporting" color="secondary" role="status">
            First message carries {tokenWords(loadedTokens(groups, modes)).replace(' a message', '')} of tools. Loaded costs that on every first message and never an extra step.
          </Text>
        </VStack>
        {baseName && changed.length > 0 && <Button label="Reset to preset" size="sm" variant="ghost" onClick={() => onChange({})} />}
      </HStack>
      <SettingList label="Capabilities">
        {groups.map((g) => (
          <SettingRow
            key={g.name}
            title={g.title}
            description={`${g.description} ${tokenWords(g.tokens)[0].toUpperCase()}${tokenWords(g.tokens).slice(1)}.`}
            control={g.locked ? <Text type="supporting" color="secondary">Always on</Text> : (
              <HStack gap={2} vAlign="center">
                {baseName && <Text type="supporting" color="secondary">{changed.includes(g.name) ? 'changed' : 'from preset'}</Text>}
                <SegmentedControl label={g.title} size="sm" value={modes[g.name] ?? 'loaded'} onChange={(m) => onChange(withMode(base, overrides, g.name, m === 'off' ? 'off' : 'loaded'))}>
                  <SegmentedControlItem value="loaded" label="Loaded" />
                  <SegmentedControlItem value="off" label="Off" />
                </SegmentedControl>
              </HStack>
            )}
          />
        ))}
      </SettingList>
    </VStack>
  )
}
