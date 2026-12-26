'use client'

/**
 * Settings, General, desktop app only, while home is a server: what agents there may use of this computer: open windows,
 * local models and folders. Everything is off until it is turned on here, and the app checks each request itself. The list
 * of windows, the folder dialog and the question before files may be changed are the app's own, not a page.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { Switch } from '@astryxdesign/core/Switch'
import { VStack } from '@astryxdesign/core/VStack'
import { useCallback, useEffect, useState } from 'react'
import { desktopAction, desktopCall, useInDesktopApp } from '@/ui/shared/choose-folder'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

interface WindowsState { on: boolean; server: string; connected: boolean; shared: number; note: string }
interface SharedProgram { id: string; name: string; on: boolean; running: boolean; models: number; warning?: string }
interface SharedFolder { id: string; name: string; path: string; write: boolean; all: boolean; on: boolean }
interface DirectState { server: string; connected: boolean; note: string; programs: SharedProgram[]; folders: SharedFolder[] }
type Answer = { ok?: true; error?: string } | undefined

const LOOK_MS = 3_000
const count = (n: number, one: string): string => `${String(n)} ${n === 1 ? one : `${one}s`}`

export function ShareComputerSetting() {
  const inApp = useInDesktopApp()
  const [windows, setWindows] = useState<WindowsState | null>(null)
  const [direct, setDirect] = useState<DirectState | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const read = useCallback(async () => {
    const [first, second] = await Promise.all([
      desktopCall<WindowsState | null>('share-windows-state').catch(() => undefined), desktopCall<DirectState | null>('share-direct-state').catch(() => undefined),
    ])
    setWindows(typeof first?.on === 'boolean' ? first : null)
    setDirect(Array.isArray(second?.folders) ? second : null)
  }, [])
  useEffect(() => {
    if (!inApp) return
    void read()
    const timer = setInterval(() => { if (!document.hidden) void read() }, LOOK_MS)
    return () => { clearInterval(timer) }
  }, [inApp, read])
  if (!inApp || (windows === null && direct === null)) return null

  async function change(name: string, arg?: unknown) {
    setBusy(true); setProblem(null)
    const answer = await desktopCall<Answer>(name, arg).catch(() => undefined)
    if (answer?.ok !== true) setProblem(answer?.error ?? 'Could not change this.')
    await read()
    setBusy(false)
  }
  const sharesDirect = direct !== null && (direct.programs.some((one) => one.on) || direct.folders.some((one) => one.on))
  const notes = [problem, windows?.note, sharesDirect ? direct.note : '', ...(direct?.programs.filter((one) => one.on).map((one) => one.warning) ?? [])].filter((note): note is string => typeof note === 'string' && note !== '')
  const onOff = (label: string, value: boolean, set: (on: boolean) => void) => <Switch label={label} isLabelHidden value={value} isDisabled={busy} onChange={set} />
  return (
    <VStack gap={3}>
      <Heading level={3}>Share this computer</Heading>
      {[...new Set(notes)].map((note) => <Banner key={note} status="warning" title={note} />)}
      <SettingList label="Share this computer">
        {windows !== null && (
          <SettingRow
            title="Open windows"
            description={!windows.on ? undefined : !windows.connected ? `Connecting to ${windows.server}` : windows.shared === 0 ? 'None chosen' : `${count(windows.shared, 'window')} shared with ${windows.server}`}
            control={(
              <HStack gap={2} vAlign="center">
                {windows.on && <Button label="Choose windows" size="sm" onClick={() => desktopAction('share-windows')} />}
                {onOff('Open windows', windows.on, (on) => void change('share-windows-set', on))}
              </HStack>
            )}
          />
        )}
        {direct?.programs.map((one) => (
          <SettingRow
            key={one.id}
            title={one.name}
            description={one.running ? count(one.models, 'model') : 'Not running'}
            control={onOff(one.name, one.on, (on) => void change('share-program-set', { id: one.id, on }))}
          />
        ))}
        {direct?.folders.map((one) => (
          <SettingRow
            key={one.id}
            title={one.name}
            description={`${one.path} · ${one.write ? 'Files may be changed' : 'Reading only'}`}
            control={(
              <HStack gap={2} vAlign="center">
                <MoreMenu
                  label={`More options for ${one.name}`} size="sm" alignment="end"
                  items={[
                    { label: one.write ? 'Reading only' : 'Allow changing files', onClick: () => void change('share-folder-set', { id: one.id, write: !one.write }) },
                    { label: one.all ? 'Leave out what .gitignore names' : 'Include what .gitignore names', onClick: () => void change('share-folder-set', { id: one.id, all: !one.all }) },
                    { label: 'Old versions', onClick: () => desktopAction('share-old-versions') },
                    { type: 'divider' },
                    { label: 'Remove', onClick: () => void change('share-folder-set', { id: one.id, remove: true }) },
                  ]}
                />
                {onOff(one.name, one.on, (on) => void change('share-folder-set', { id: one.id, on }))}
              </HStack>
            )}
          />
        ))}
        {direct !== null && <SettingRow title="Folders" control={<Button label="Add a folder" size="sm" isDisabled={busy} onClick={() => void change('share-folder-add')} />} />}
      </SettingList>
    </VStack>
  )
}
