'use client'

/**
 * Settings: profile (from the BFF's identity), theme (light / dark / system,
 * stored in the `agentry_theme` cookie) and chat display options.
 */
import { DesktopRows, DesktopShowSetting } from './DesktopRows'
import { HomeSetting } from './HomeSetting'
import { ShareComputerSetting } from './ShareComputerSetting'
import { SharePanel } from './SharePanel'
import { VoiceSetting } from './VoiceSetting'
import { Heading } from '@astryxdesign/core/Heading'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useFeature } from '@/ui/shell/features'
import { readShowSteps, writeShowSteps } from '@/chat/show-steps'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import type { ShellIdentity } from '@/ui/shell/UserMenu'
import { parseThemeMode, writeThemeCookie, type ThemeMode } from '@/ui/theme/theme-cookie'

export function SettingsForm({
  identity,
  theme: initialTheme,
}: {
  identity: ShellIdentity
  theme: ThemeMode
}) {
  const router = useRouter()
  const bots = useFeature('bots')
  const [theme, setTheme] = useState<ThemeMode>(initialTheme)
  const [showSteps, setShowSteps] = useState(false)
  useEffect(() => setShowSteps(readShowSteps()), [])

  function changeTheme(value: string) {
    const mode = parseThemeMode(value)
    setTheme(mode)
    writeThemeCookie(mode)
    router.refresh()
  }

  return (
    <VStack gap={6} padding={4} width="100%" maxWidth={720}>
      <Heading level={2}>General</Heading>
      <VStack gap={2}>
        <Heading level={3}>Profile</Heading>
        <SettingList label="Profile">
          <SettingRow title="Name" control={<Text color="secondary">{identity.displayName}</Text>} />
          {identity.owner && <SettingRow title="Owner" control={<Text color="secondary">{identity.owner}</Text>} />}
          <SettingRow title="Roles" control={<Text color="secondary">{identity.roles.length > 0 ? identity.roles.join(', ') : 'None'}</Text>} />
        </SettingList>
      </VStack>
      <VStack gap={2}>
        <Heading level={3}>Appearance</Heading>
        <SettingList label="Appearance">
          <SettingRow
            title="Theme"
            control={
              <SegmentedControl label="Theme" size="sm" value={theme} onChange={changeTheme}>
                <SegmentedControlItem value="system" label="System" />
                <SegmentedControlItem value="light" label="Light" />
                <SegmentedControlItem value="dark" label="Dark" />
              </SegmentedControl>
            }
          />
        </SettingList>
      </VStack>
      <VStack gap={2}>
        <Heading level={3}>Chat</Heading>
        <SettingList label="Chat">
          <SettingRow
            title="Always show steps"
            control={
              <Switch
                label="Always show steps"
                isLabelHidden
                value={showSteps}
                onChange={(on) => {
                  setShowSteps(on)
                  writeShowSteps(on)
                }}
              />
            }
          />
        </SettingList>
      </VStack>
      <VoiceSetting />
      <VStack gap={2}>
        <Heading level={3}>Features</Heading>
        <SettingList label="Features">
          <SettingRow title="Bots" control={<Text color="secondary">{bots ? 'On' : 'Off'}</Text>} />
        </SettingList>
      </VStack>
      <HomeSetting />
      <ShareComputerSetting />
      <SharePanel />
      <DesktopShowSetting />
      <DesktopRows label="This computer" rows={[{ action: 'workspace-folder', title: 'Workspace folder', button: 'Choose folder' }, { action: 'servers', title: 'Servers and sandbox service', button: 'Open' }]} />
    </VStack>
  )
}
