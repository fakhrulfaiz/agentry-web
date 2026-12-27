'use client'

/** Linux desktop app on GNOME: the shortcut that stops agents at once (`desktop/screen-escape.mjs`). Nothing anywhere else. */
import { Button } from '@astryxdesign/core/Button'
import { useEffect, useState } from 'react'
import { desktopCall } from '@/ui/shared/choose-folder'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

type StopKey = { now: string; keys: string } | null

export function StopKeySetting() {
  const [key, setKey] = useState<StopKey>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    void desktopCall<StopKey>('stop-key', 'state').then((next) => { if (alive) setKey(next ?? null) }, () => undefined)
    return () => { alive = false }
  }, [])
  async function add() {
    setBusy(true)
    const next = await desktopCall<StopKey>('stop-key', 'add').catch(() => undefined)
    setFailed(!next?.now)
    if (next) setKey(next)
    setBusy(false)
  }
  if (typeof key?.now !== 'string') return null
  return (
    <SettingList>
      <SettingRow
        title="Shortcut to stop bots"
        description={failed ? 'Could not add it. Try again.' : key.now || key.keys}
        control={key.now ? undefined : <Button label="Add" variant="secondary" size="sm" isLoading={busy} onClick={() => void add()} />}
      />
    </SettingList>
  )
}
