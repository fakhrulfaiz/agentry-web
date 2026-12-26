'use client'

/** Linux desktop app on GNOME: the extension bots need to see windows, with Set up (`desktop/gnome-helper.mjs`). Nothing where it is ready or not needed. */
import { Button } from '@astryxdesign/core/Button'
import { useEffect, useState } from 'react'
import { desktopCall } from '@/ui/shared/choose-folder'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

type Helper = { state: 'none' | 'ready' | 'missing' | 'sign-in' | 'unsupported'; version?: string }

export function ScreenHelper() {
  const [helper, setHelper] = useState<Helper>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    void desktopCall<Helper>('screen-helper', 'state').then((next) => { if (alive) setHelper(next) }, () => undefined)
    return () => { alive = false }
  }, [])
  async function setUp() {
    setBusy(true)
    setFailed(false)
    try {
      setHelper(await desktopCall<Helper>('screen-helper', 'set-up'))
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  if (helper?.state === 'missing') {
    return (
      <SettingList>
        <SettingRow
          title="GNOME extension"
          description={failed ? 'Could not set it up. Try again.' : 'Bots cannot see your windows without it'}
          control={<Button label="Set up" variant="secondary" size="sm" isLoading={busy} onClick={() => void setUp()} />}
        />
      </SettingList>
    )
  }
  if (helper?.state === 'sign-in') return <SettingList><SettingRow title="GNOME extension" description="Log out of your computer and in again to finish" /></SettingList>
  if (helper?.state === 'unsupported') return <SettingList><SettingRow title="GNOME extension" description={`Does not work with GNOME ${helper.version ?? ''}. Bots can press buttons and fill in text, but see no pictures`} /></SettingList>
  return null
}
