'use client'

/**
 * Settings: profile (from the BFF's identity), theme (light / dark / system,
 * stored in the `agentry_theme` cookie) and chat display options.
 */
import { DesktopRows, DesktopShowSetting } from './DesktopRows'
import { SharePanel } from './SharePanel'
import { Card } from '@astryxdesign/core/Card'
import { Heading } from '@astryxdesign/core/Heading'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Switch } from '@astryxdesign/core/Switch'
import { VStack } from '@astryxdesign/core/VStack'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useFeature } from '@/ui/shell/features'
import { readShowSteps, writeShowSteps } from '@/chat/show-steps'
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
      <Card padding={5}>
        <VStack gap={3}>
          <Heading level={2}>Profile</Heading>
          <MetadataList>
            <MetadataListItem label="Name">{identity.displayName}</MetadataListItem>
            {identity.owner && <MetadataListItem label="Owner">{identity.owner}</MetadataListItem>}
            <MetadataListItem label="Roles">{identity.roles.length > 0 ? identity.roles.join(', ') : 'None'}</MetadataListItem>
          </MetadataList>
        </VStack>
      </Card>
      <Card padding={5}>
        <VStack gap={3}>
          <Heading level={2}>Appearance</Heading>
          <SegmentedControl label="Theme" value={theme} onChange={changeTheme}>
            <SegmentedControlItem value="system" label="System" />
            <SegmentedControlItem value="light" label="Light" />
            <SegmentedControlItem value="dark" label="Dark" />
          </SegmentedControl>
        </VStack>
      </Card>
      <Card padding={5}>
        <VStack gap={3}>
          <Heading level={2}>Chat</Heading>
          <Switch
            label="Always show steps"
            value={showSteps}
            onChange={(on) => {
              setShowSteps(on)
              writeShowSteps(on)
            }}
          />
        </VStack>
      </Card>
      <Card padding={5}>
        <VStack gap={3}>
          <Heading level={2}>Features</Heading>
          <MetadataList>
            <MetadataListItem label="Bots">{bots ? 'On' : 'Off'}</MetadataListItem>
          </MetadataList>
        </VStack>
      </Card>
      <SharePanel />
      <DesktopShowSetting />
      <DesktopRows label="This computer" rows={[{ action: 'workspace-folder', title: 'Workspace folder', button: 'Choose folder' }, { action: 'servers', title: 'Servers and sandbox service', button: 'Open' }]} />
    </VStack>
  )
}
