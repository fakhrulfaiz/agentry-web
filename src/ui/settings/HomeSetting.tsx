'use client'

/**
 * Settings, General, desktop app only: which Agentry does the work, this computer or a server saved in the app. While it is a
 * server, this computer's own Agentry sleeps, so its bots are named before the change.
 */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Selector } from '@astryxdesign/core/Selector'
import { VStack } from '@astryxdesign/core/VStack'
import { useCallback, useEffect, useState } from 'react'
import { desktopAction, desktopCall, useInDesktopApp } from '@/ui/shared/choose-folder'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { MoveBotsDialog, MoveBotsRow, type MoveState } from './MoveBots'

interface HomeState { home: string; places: { id: string; name: string }[]; bots: string[]; hasLocal?: boolean; move?: MoveState }

/** "Sara, Tom and 3 more". */
export function named(names: readonly string[]): string {
  const shown = names.slice(0, 3)
  const more = names.length - shown.length
  if (more > 0) return `${shown.join(', ')} and ${String(more)} more`
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1) ?? ''}`
}

export function HomeSetting() {
  const inApp = useInDesktopApp()
  const [state, setState] = useState<HomeState | null>(null)
  const [wanted, setWanted] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const read = useCallback(async () => {
    const answer = await desktopCall<HomeState>('home-state').catch(() => undefined)
    if (Array.isArray(answer?.places)) setState(answer)
  }, [])
  useEffect(() => {
    if (!inApp) return
    void read()
    const again = () => void read()
    window.addEventListener('focus', again)
    return () => { window.removeEventListener('focus', again) }
  }, [inApp, read])
  if (!inApp || state === null) return null

  async function change(id: string) {
    setWanted(null); setBusy(true); setProblem(null)
    const answer = await desktopCall<{ ok?: true; error?: string }>('home-set', id).catch(() => undefined)
    // Changed: this window is replaced by the new home's.
    if (answer?.ok !== true) setProblem(answer?.error ?? 'Could not change home.')
    setBusy(false)
  }
  const onlyHere = state.places.length < 2
  const target = state.places.find((place) => place.id === wanted)
  return (
    <VStack gap={3}>
      {problem !== null && <Banner status="warning" title={problem} />}
      <SettingList label="Home">
        <SettingRow
          title="Home"
          control={onlyHere
            ? <Button label="Add a server" size="sm" onClick={() => desktopAction('servers')} />
            : (
              <Selector
                label="Home" isLabelHidden size="sm" width={220} isDisabled={busy} value={state.home}
                options={state.places.map((place) => ({ value: place.id, label: place.name }))}
                onChange={(next) => {
                  if (next === null || next === state.home) return
                  if (state.bots.length > 0 && next !== 'local') setWanted(next)
                  else void change(next)
                }}
              />
            )}
        />
        {state.move !== undefined && <MoveBotsRow home={state.home} name={state.places.find((place) => place.id === state.home)?.name ?? ''} hasLocal={state.hasLocal === true} state={state.move} onLook={read} />}
      </SettingList>
      {target !== undefined && state.move !== undefined && (
        <MoveBotsDialog
          server={target.id} name={target.name} state={state.move} onLook={read}
          onClose={() => setWanted(null)} leave={() => void change(target.id)}
        />
      )}
      {/* An older desktop app cannot move bots. */}
      <AlertDialog
        isOpen={target !== undefined && state.move === undefined}
        onOpenChange={(open) => { if (!open) setWanted(null) }}
        title={`Make ${target?.name ?? ''} your home?`}
        description={`${named(state.bots)} ${state.bots.length === 1 ? 'stops' : 'stop'} while this computer's Agentry is asleep. Nothing is deleted.`}
        actionLabel="Change home"
        actionVariant="primary"
        onAction={() => { if (target !== undefined) void change(target.id) }}
      />
    </VStack>
  )
}
