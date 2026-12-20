'use client'

/** Whether an agent or bot has a web browser. */
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import type { AgentForm } from '@/agents/form'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

export function BrowserSetting({ value, onChange }: { value: AgentForm['browser']; onChange(next: AgentForm['browser']): void }) {
  return (
    <SettingList>
      <SettingRow title="Web browser">
        <SegmentedControl label="Web browser" value={value} onChange={(next) => onChange(next as AgentForm['browser'])}>
          <SegmentedControlItem value="auto" label="Auto" />
          <SegmentedControlItem value="on" label="On" />
          <SegmentedControlItem value="off" label="Off" />
        </SegmentedControl>
      </SettingRow>
    </SettingList>
  )
}
