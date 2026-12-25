'use client'

/**
 * Settings, General, desktop app only, while home is a server: agents there may use the windows the person ticks on this
 * computer. The list of windows is the app's own, not a page.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Switch } from '@astryxdesign/core/Switch'
import { VStack } from '@astryxdesign/core/VStack'
import { useCallback, useEffect, useState } from 'react'
import { desktopAction, desktopCall, useInDesktopApp } from '@/ui/shared/choose-folder'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

interface ShareState { on: boolean; server: string; connected: boolean; shared: number; note: string }

const LOOK_MS = 3_000

export function ShareComputerSetting() {
  const inApp = useInDesktopApp()
  const [state, setState] = useState<ShareState | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const read = useCallback(async () => {
    const answer = await desktopCall<ShareState | null>('share-windows-state').catch(() => undefined)
    setState(typeof answer?.on === 'boolean' ? answer : null)
  }, [])
  useEffect(() => {
    if (!inApp) return
    void read()
    const timer = setInterval(() => { if (!document.hidden) void read() }, LOOK_MS)
    return () => { clearInterval(timer) }
  }, [inApp, read])
  if (!inApp || state === null) return null

  async function change(on: boolean) {
    setBusy(true); setProblem(null)
    const answer = await desktopCall<{ ok?: true; error?: string }>('share-windows-set', on).catch(() => undefined)
    if (answer?.ok !== true) setProblem(answer?.error ?? 'Could not change this.')
    await read()
    setBusy(false)
  }
  const note = problem ?? (state.note === '' ? null : state.note)
  return (
    <VStack gap={3}>
      {note !== null && <Banner status="warning" title={note} />}
      <SettingList label="Share this computer">
        <SettingRow
          title="Share this computer"
          description={!state.on ? undefined : !state.connected ? `Connecting to ${state.server}` : state.shared === 0 ? 'No windows shared' : `${String(state.shared)} ${state.shared === 1 ? 'window' : 'windows'} shared with ${state.server}`}
          control={(
            <HStack gap={2} vAlign="center">
              {state.on && <Button label="Choose windows" size="sm" onClick={() => desktopAction('share-windows')} />}
              <Switch label="Share this computer" isLabelHidden value={state.on} isDisabled={busy} onChange={(on) => void change(on)} />
            </HStack>
          )}
        />
      </SettingList>
    </VStack>
  )
}
