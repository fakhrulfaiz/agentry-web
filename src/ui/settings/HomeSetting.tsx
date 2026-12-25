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
import { useEffect, useState } from 'react'
import { desktopAction, desktopCall, useInDesktopApp } from '@/ui/shared/choose-folder'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

interface HomeState { home: string; places: { id: string; name: string }[]; bots: string[] }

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
  useEffect(() => {
    if (!inApp) return
    let alive = true
    const read = () => void desktopCall<HomeState>('home-state').then((answer) => { if (alive && Array.isArray(answer?.places)) setState(answer) }, () => undefined)
    read()
    window.addEventListener('focus', read)
    return () => { alive = false; window.removeEventListener('focus', read) }
  }, [inApp])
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
      </SettingList>
      <AlertDialog
        isOpen={target !== undefined}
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
