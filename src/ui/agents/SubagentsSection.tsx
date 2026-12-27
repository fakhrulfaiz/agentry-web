'use client'

/** Subagents of an agent or bot: whether it may start them, how many, which ones, and handing over all coding. */
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Switch } from '@astryxdesign/core/Switch'
import { VStack } from '@astryxdesign/core/VStack'
import { MAX_SUBAGENTS, type AgentForm } from '@/agents/form'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { DelegationSection } from './DelegationSection'
import { HandOverCoding } from './HandOverCoding'

export type SubagentSettings = Pick<AgentForm, 'subagents' | 'maxSubagents' | 'delegation' | 'handOverCoding'>

export function SubagentsSection({ value, onChange, selfId, kind = 'agent' }: { value: SubagentSettings; onChange(patch: Partial<SubagentSettings>): void; selfId?: string; kind?: 'agent' | 'bot' }) {
  return (
    <VStack gap={4}>
      <SettingList>
        <SettingRow>
          <Switch label={`Let this ${kind} delegate to subagents`} value={value.subagents} onChange={(subagents) => onChange({ subagents })} />
        </SettingRow>
      </SettingList>
      {value.subagents && (
        <>
          <SettingList>
            <SettingRow
              title="Most at once"
              control={
                <SegmentedControl label="Most subagents at once" size="sm" value={String(value.maxSubagents)} onChange={(n) => onChange({ maxSubagents: Number(n) })}>
                  {Array.from({ length: MAX_SUBAGENTS }, (_, i) => String(i + 1)).map((n) => <SegmentedControlItem key={n} value={n} label={n} />)}
                </SegmentedControl>
              }
            />
          </SettingList>
          <DelegationSection value={value.delegation} onChange={(delegation) => onChange({ delegation })} selfId={selfId} />
        </>
      )}
      <HandOverCoding value={value.handOverCoding} onChange={(handOverCoding) => onChange({ handOverCoding })} delegationOn={value.subagents && value.delegation.mode !== 'off'} />
    </VStack>
  )
}
