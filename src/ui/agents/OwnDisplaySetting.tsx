'use client'

/** One switch for this computer (Linux desktop app on GNOME): windows that bots open go to a display that no monitor shows. Nothing where it cannot be made. */
import { Switch } from '@astryxdesign/core/Switch'
import { useEffect, useState } from 'react'
import { api, ApiError } from '@/api/client'
import type { OwnDisplay } from '@/api/types'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

export function OwnDisplaySetting() {
  const [display, setDisplay] = useState<OwnDisplay | null>(null)
  const [error, setError] = useState<string | null>(null)
  // An API without it has nothing to switch.
  useEffect(() => { void api.getOwnDisplay().then(setDisplay, () => undefined) }, [])
  if (display === null || !display.available) return null
  const change = async (on: boolean) => {
    setError(null)
    try {
      setDisplay(await api.setOwnDisplay(on))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not change the setting.')
    }
  }
  return (
    <SettingList>
      <SettingRow
        title="Give them their own display"
        description={error ?? 'All bots and agents'}
        control={<Switch label="Give them their own display" isLabelHidden value={display.on} onChange={(on) => void change(on)} />}
      />
    </SettingList>
  )
}
