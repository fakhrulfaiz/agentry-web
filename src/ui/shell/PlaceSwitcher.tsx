'use client'

/**
 * Desktop app: which Agentry this window shows (this computer, or a server it is connected to), and switching between them.
 * Each keeps its own chats and bots, so the name is always in view. Nothing shows while there is only this computer.
 */
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { Icon } from '@astryxdesign/core/Icon'
import { useToast } from '@astryxdesign/core/Toast'
import { CheckIcon, ChevronUpDownIcon, ComputerDesktopIcon, ServerStackIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useState } from 'react'
import { desktopAction, desktopCall, useInDesktopApp } from '@/ui/shared/choose-folder'

interface Place { id: string; name: string; active: boolean; asleep?: boolean }

const styles = stylex.create({ button: { justifyContent: 'flex-start' } })

export function PlaceSwitcher() {
  const inApp = useInDesktopApp()
  const toast = useToast()
  const [places, setPlaces] = useState<Place[]>([])
  const [opening, setOpening] = useState<Place | null>(null)
  useEffect(() => {
    if (!inApp) return
    let alive = true
    const read = () => void desktopCall<Place[]>('places').then((list) => { if (alive && Array.isArray(list)) setPlaces(list) }, () => undefined)
    read()
    // A server may have been added in the app's own Servers window since.
    window.addEventListener('focus', read)
    return () => { alive = false; window.removeEventListener('focus', read) }
  }, [inApp])
  const active = places.find((place) => place.active)
  if (places.length < 2 || active === undefined) return null

  async function open(place: Place) {
    setOpening(place)
    const answer = await desktopCall<{ result?: string }>('open-place', place.id).catch(() => undefined)
    setOpening(null)
    // Switched: this window is replaced by the other place's. Anything else leaves it here, with the reason.
    if (answer?.result === 'unreachable') toast({ type: 'error', body: `${place.name} is not answering.` })
    else if (answer?.result !== 'switched' && answer?.result !== 'superseded') toast({ type: 'error', body: `Could not open ${place.name}.` })
  }
  return (
    <DropdownMenu
      button={{
        label: opening === null ? active.name : opening.asleep === true ? `Waking ${opening.name}` : `Opening ${opening.name}`,
        'aria-label': `Showing ${active.name}. Switch to another Agentry`,
        variant: 'ghost',
        width: '100%',
        xstyle: styles.button,
        icon: <Icon icon={active.id === 'local' ? ComputerDesktopIcon : ServerStackIcon} size="sm" />,
        endContent: <Icon icon={ChevronUpDownIcon} size="sm" color="secondary" />,
        isLoading: opening !== null,
      }}
      hasChevron={false}
      placement="above"
      items={[
        ...places.map((place) => ({
          label: place.asleep === true ? `${place.name} (asleep)` : place.name,
          icon: place.id === 'local' ? ComputerDesktopIcon : ServerStackIcon,
          ...(place.active ? { endContent: <Icon icon={CheckIcon} size="sm" color="accent" /> } : {}),
          onClick: () => { if (!place.active) void open(place) },
        })),
        { type: 'divider' as const },
        { label: 'Manage servers', onClick: () => desktopAction('servers') },
      ]}
    />
  )
}
