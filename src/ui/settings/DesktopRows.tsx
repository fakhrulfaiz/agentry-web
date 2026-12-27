'use client'

/** Settings that exist only in the desktop app, as rows for the page they belong to (nothing renders in a browser). */
import { Button } from '@astryxdesign/core/Button'
import { Selector } from '@astryxdesign/core/Selector'
import { useEffect, useState } from 'react'
import { desktopAction, desktopCall, useInDesktopApp, type DesktopAction } from '@/ui/shared/choose-folder'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

export function DesktopRows({ label, rows }: { label: string; rows: ReadonlyArray<{ action: DesktopAction; title: string; button: string }> }) {
  const inApp = useInDesktopApp()
  if (!inApp) return null
  return (
    <SettingList label={label}>
      {rows.map((row) => (
        <SettingRow key={row.action} title={row.title} control={<Button label={row.button} size="sm" onClick={() => desktopAction(row.action)} />} />
      ))}
    </SettingList>
  )
}

const SHOW = [
  { value: 'both', label: 'Chats and bots' },
  { value: 'chat', label: 'Chats and agents only' },
  { value: 'bots', label: 'Bots only' },
]

/** What the app shows (the tray's Show menu): changing it restarts the app's web server, so the window reloads. */
export function DesktopShowSetting() {
  const inApp = useInDesktopApp()
  const [scope, setScope] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!inApp) return
    void desktopCall<{ ui?: string }>('ui-state').then((answer) => { if (typeof answer?.ui === 'string') setScope(answer.ui) })
  }, [inApp])
  if (!inApp || scope === null) return null
  const change = (next: string | null) => {
    if (next === null || next === scope || busy) return
    setScope(next)
    setBusy(true)
    void desktopCall('ui-set', next).finally(() => setBusy(false))
  }
  return (
    <SettingList label="Show">
      <SettingRow title="Show" control={<Selector label="Show" isLabelHidden size="sm" width={220} options={SHOW} value={scope} isDisabled={busy} onChange={change} />} />
    </SettingList>
  )
}
