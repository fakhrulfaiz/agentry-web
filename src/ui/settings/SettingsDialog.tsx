'use client'

/**
 * Settings as one dialog over the current page (like a desktop app's settings window): the page list with search on
 * the left, the chosen page on the right. Open on any page with `?settings=<page>`, so links and Back work.
 */
import * as stylex from '@stylexjs/stylex'
import { Dialog } from '@astryxdesign/core/Dialog'
import { Heading } from '@astryxdesign/core/Heading'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import type { ShellIdentity } from '@/ui/shell/UserMenu'
import type { ThemeMode } from '@/ui/theme/theme-cookie'
import { ChannelsPage } from './ChannelsPage'
import { ModelsPage } from './ModelsPage'
import { NotificationsPage } from './NotificationsPage'
import { SettingsForm } from './SettingsForm'
import { SettingsSidebar } from './SettingsSidebar'
import { SETTINGS_PARAM, settingsHref, settingsPageId, type SettingsPageId } from './settings-index'
import { UsageSettingsPage } from './UsageLimitsPage'
import { VaultPage } from './VaultPage'

const WIDE = '@media (min-width: 900px)'

const ui = stylex.create({
  shell: { display: 'flex', flexDirection: 'column', blockSize: 'min(760px, 94dvh)' },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: 16,
    paddingBlock: 14,
    paddingInlineStart: 24,
    paddingInlineEnd: 16,
    borderBlockEndWidth: 1,
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: 'var(--color-border)',
  },
  title: { flexGrow: 1, minInlineSize: 0 },
  split: {
    flexGrow: 1,
    minBlockSize: 0,
    display: 'grid',
    gridTemplateColumns: { default: 'minmax(0, 1fr)', [WIDE]: '240px minmax(0, 1fr)' },
    gridTemplateRows: { default: 'auto minmax(0, 1fr)', [WIDE]: 'minmax(0, 1fr)' },
  },
  menu: {
    overflowY: 'auto',
    borderStyle: 'solid',
    borderColor: 'var(--color-border)',
    borderWidth: 0,
    borderBlockEndWidth: { default: 1, [WIDE]: 0 },
    borderInlineEndWidth: { default: 0, [WIDE]: 1 },
  },
  page: { overflowY: 'auto', minBlockSize: 0 },
})

export interface SettingsDialogProps {
  identity: ShellIdentity
  theme: ThemeMode
  /** Whether channel controls are shown (the API still checks admin on writes). */
  canConfigureChannels: boolean
}

export function SettingsDialog({ identity, theme, canConfigureChannels }: SettingsDialogProps) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const page = settingsPageId(params.get(SETTINGS_PARAM))
  if (page === null) return null

  const go = (next: SettingsPageId | null) => router.replace(settingsHref(pathname, params.toString(), next), { scroll: false })

  return (
    <Dialog isOpen onOpenChange={open => { if (!open) go(null) }} width="min(1040px, 96vw)" maxHeight="94dvh" padding={0} aria-label="Settings">
      <div {...stylex.props(ui.shell)}>
        <div {...stylex.props(ui.header)}>
          <div {...stylex.props(ui.title)}>
            <Heading level={2}>Settings</Heading>
          </div>
          <IconButton label="Close settings" tooltip="Close (Esc)" icon={<Icon icon={XMarkIcon} />} variant="ghost" size="sm" onClick={() => go(null)} />
        </div>
        <div {...stylex.props(ui.split)}>
          <div {...stylex.props(ui.menu)}>
            <SettingsSidebar page={page} onPick={go} />
          </div>
          <section aria-label="Settings page" {...stylex.props(ui.page)}>
            {page === 'general' && <SettingsForm identity={identity} theme={theme} />}
            {page === 'models' && <ModelsPage />}
            {page === 'vault' && <VaultPage />}
            {page === 'usage' && <UsageSettingsPage />}
            {page === 'notifications' && <NotificationsPage onOpenChannels={() => go('channels')} />}
            {page === 'channels' && <ChannelsPage isAdmin={canConfigureChannels} />}
          </section>
        </div>
      </div>
    </Dialog>
  )
}
