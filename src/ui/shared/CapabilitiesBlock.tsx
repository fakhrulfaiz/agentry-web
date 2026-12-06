'use client'

/**
 * Tool groups as rows: each group's name, plain-words help with its token cost, and Loaded / Off. A prominent
 * line gives the cost of every first message (and the difference from the preset once something changed);
 * changed rows carry a mark and their own Reset, and Reset to preset undoes them all. Groups that are off by
 * default for this kind and untouched sit under "More tools". Generic: agents and bots both use it.
 */
import { Button } from '@astryxdesign/core/Button'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { HStack } from '@astryxdesign/core/HStack'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useState } from 'react'
import { changedGroups, compactTokens, effectiveModes, loadedTokens, tokenWords, withMode, type SimpleMode } from '@/agents/capabilities'
import type { ToolGroupInfo, ToolGroupModes } from '@/api/types'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

const styles = stylex.create({
  /** One width for every row's control so the switches line up in a column. */
  control: { minWidth: 120 },
})

export function CapabilitiesBlock({ groups, base, overrides, baseName, kind = 'agent', onChange }: {
  groups: ToolGroupInfo[]
  /** The mode each group has before this agent's own changes. */
  base: Record<string, SimpleMode>
  overrides: ToolGroupModes
  /** The preset's name; absent when the agent follows no preset (rows then carry no marks). */
  baseName?: string | null
  /** Whose server defaults decide which groups are tucked under "More tools". */
  kind?: 'agent' | 'bot'
  onChange(next: ToolGroupModes): void
}) {
  const [more, setMore] = useState(false)
  const modes = effectiveModes(base, overrides)
  const changed = changedGroups(base, overrides)
  const total = loadedTokens(groups, modes)
  const diff = total - loadedTokens(groups, base)

  const hidden = (g: ToolGroupInfo) => !g.locked && (g.defaults[kind] ?? g.defaults.agent) === 'off' && !changed.includes(g.name) && modes[g.name] === 'off'
  const rank = (g: ToolGroupInfo) => (g.locked ? 0 : modes[g.name] === 'off' ? 2 : 1)
  const visible = groups.filter((g) => !hidden(g)).sort((a, b) => rank(a) - rank(b))
  const tucked = groups.filter(hidden)

  const row = (g: ToolGroupInfo) => {
    const isChanged = changed.includes(g.name)
    return (
      <SettingRow
        key={g.name}
        title={g.title}
        description={`${g.description} ${tokenWords(g.tokens)[0].toUpperCase()}${tokenWords(g.tokens).slice(1)}.`}
        control={g.locked ? <Text type="supporting" color="secondary">Always on</Text> : (
          <VStack gap={1} hAlign="end" xstyle={styles.control}>
            <SegmentedControl label={g.title} size="sm" value={modes[g.name] ?? 'loaded'} onChange={(m) => onChange(withMode(base, overrides, g.name, m === 'off' ? 'off' : 'loaded'))}>
              <SegmentedControlItem value="loaded" label="Loaded" />
              <SegmentedControlItem value="off" label="Off" />
            </SegmentedControl>
            {baseName && isChanged && (
              <HStack gap={1} vAlign="center">
                <Text type="supporting" color="secondary">changed</Text>
                <Button label="Reset" size="sm" variant="ghost" onClick={() => onChange(withMode(base, overrides, g.name, base[g.name] ?? 'loaded'))} />
              </HStack>
            )}
          </VStack>
        )}
      />
    )
  }

  return (
    <VStack gap={3}>
      <HStack gap={3} vAlign="center" wrap="wrap">
        <VStack gap={0.5}>
          <Text weight="medium">Capabilities</Text>
          <Text role="status" weight="medium">
            About {compactTokens(total)} tokens on every first message
            {baseName && diff !== 0 ? ` (${diff < 0 ? '−' : '+'}${compactTokens(diff)} vs ${baseName})` : ''}
          </Text>
          <Text type="supporting" color="secondary">Loaded tools are sent with every first message. Off tools are not available.</Text>
        </VStack>
        {baseName && changed.length > 0 && <Button label="Reset to preset" size="sm" variant="ghost" onClick={() => onChange({})} />}
      </HStack>
      <SettingList label="Capabilities">{visible.map(row)}</SettingList>
      {tucked.length > 0 && (
        <Collapsible isOpen={more} onOpenChange={setMore} trigger={<Text type="label">{`More tools (${String(tucked.length)})`}</Text>}>
          {more && <SettingList label="More tools">{tucked.map(row)}</SettingList>}
        </Collapsible>
      )}
    </VStack>
  )
}
