'use client'

/** Whether an agent or bot has a web browser. */
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import type { AgentForm } from '@/agents/form'
import { useOwnComputers } from '@/computers/use-own-computers'
import { useInDesktopApp } from '@/ui/shared/choose-folder'
import { VStack } from '@astryxdesign/core/VStack'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { ScreenHelper } from '@/ui/agents/ScreenHelper'
import { StopKeySetting } from '@/ui/agents/StopKeySetting'
import { OwnDisplaySetting } from '@/ui/agents/OwnDisplaySetting'
import { ScreenApps } from './ScreenApps'

const COMPUTERS_MS = 15_000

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

/** Whether an agent or bot may use this computer's screen (desktop app only; each chat still asks first). */
export function ScreenSetting({ value, onChange }: { value: boolean; onChange(next: boolean): void }) {
  if (!useInDesktopApp()) return null
  return (
    <VStack gap={3}>
      <SettingList>
        <SettingRow title="This computer's screen">
          <Switch label="This computer's screen" isLabelHidden value={value} onChange={onChange} />
        </SettingRow>
      </SettingList>
      {value && <ScreenHelper />}
      {value && <StopKeySetting />}
      {value && <OwnDisplaySetting />}
      {value && <ScreenApps />}
    </VStack>
  )
}

/** What an agent or bot may do in the windows the person shares from their own computers (each chat still asks first). */
export function YourComputersSetting({ value, onChange }: { value: AgentForm['computers']; onChange(next: AgentForm['computers']): void }) {
  const { list } = useOwnComputers(COMPUTERS_MS)
  return (
    <SettingList>
      <SettingRow title="Your computers">
        <SegmentedControl label="Your computers" value={value} onChange={(next) => onChange(next as AgentForm['computers'])}>
          <SegmentedControlItem value="off" label="Off" />
          <SegmentedControlItem value="look" label="Look" />
          <SegmentedControlItem value="use" label="Use" />
        </SegmentedControl>
      </SettingRow>
      {(list?.data ?? []).map((one) => (
        <SettingRow key={one.id} title={one.name} control={<Text type="supporting" color="secondary">{one.connected ? 'Connected' : 'Not connected'}</Text>} />
      ))}
    </SettingList>
  )
}
