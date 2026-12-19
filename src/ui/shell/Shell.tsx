'use client'

import { AppShell } from '@astryxdesign/core/AppShell'
import { Suspense, type ReactNode } from 'react'
import { useSkillsLoader } from '@/skills/skills-store'
import { AskAgentryLauncher } from './AskAgentryLauncher'
import { FeaturesProvider } from './features'
import { Sidebar } from './Sidebar'
import { ALL_FEATURES_ON, type Features } from '@/features/parse'
import type { ShellIdentity } from './UserMenu'
import { SettingsDialog, type SettingsDialogProps } from '@/ui/settings/SettingsDialog'

/** The signed-in frame: the sidebar (a drawer below 768px) beside the page. */
export function Shell({ identity, settings, features, children }: { identity: ShellIdentity; settings: Omit<SettingsDialogProps, 'identity'>; features?: Features; children: ReactNode }) {
  useSkillsLoader()
  return (
    <FeaturesProvider features={features ?? ALL_FEATURES_ON}>
      <AppShell sideNav={<Sidebar identity={identity} />} variant="elevated" contentPadding={0}>
        {children}
      </AppShell>
      <AskAgentryLauncher />
      <Suspense fallback={null}>
        <SettingsDialog identity={identity} {...settings} />
      </Suspense>
    </FeaturesProvider>
  )
}
