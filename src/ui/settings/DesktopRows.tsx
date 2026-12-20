'use client'

/** Settings that exist only in the desktop app, as rows for the page they belong to (nothing renders in a browser). */
import { Button } from '@astryxdesign/core/Button'
import { useEffect, useState } from 'react'
import { desktopAction, inDesktopApp, type DesktopAction } from '@/ui/shared/choose-folder'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

export function DesktopRows({ label, rows }: { label: string; rows: ReadonlyArray<{ action: DesktopAction; title: string; button: string }> }) {
  // The app's bridge is not there on the server: decide once the page is in the browser.
  const [inApp, setInApp] = useState(false)
  useEffect(() => setInApp(inDesktopApp()), [])
  if (!inApp) return null
  return (
    <SettingList label={label}>
      {rows.map((row) => (
        <SettingRow key={row.action} title={row.title} control={<Button label={row.button} size="sm" onClick={() => desktopAction(row.action)} />} />
      ))}
    </SettingList>
  )
}
