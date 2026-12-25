'use client'

/** Your computers: the person's own machines, by the windows they share in Agentry Link, above the sandboxes. */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { ComputerDesktopIcon, PlusIcon } from '@heroicons/react/24/outline'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { OwnComputer, OwnComputerList, SandboxServiceList } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { CardGrid, EntityCard } from '@/ui/cards/EntityCard'
import { useCachedState } from '@/ui/page-cache'
import { IconTile } from '@/ui/shared/IconTile'
import { ConnectComputerDialog } from './ConnectComputerDialog'

const POLL_MS = 10_000

/** The windows shared now, in one line. */
export function sharedWords(computer: Pick<OwnComputer, 'connected' | 'windows'>): string {
  if (!computer.connected) return 'Not connected'
  const titles = computer.windows.map((window) => window.title || window.app)
  if (titles.length === 0) return 'Shares no window'
  return titles.length <= 3 ? titles.join(', ') : `${titles.slice(0, 3).join(', ')} and ${titles.length - 3} more`
}

export function ComputersSection({ services }: { services: SandboxServiceList | null }) {
  const [list, setList] = useCachedState<OwnComputerList>('sandboxes.computers')
  const [isConnecting, setConnecting] = useState(false)
  const [removing, setRemoving] = useState<OwnComputer | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // An older API has no such route: the section stays away.
  const load = useCallback(() => Promise.resolve().then(() => api.listOwnComputers()).then((next) => { if (Array.isArray(next?.data)) setList(next) }, () => undefined), [setList])

  useEffect(() => {
    void load()
    const again = () => { if (document.visibilityState === 'visible') void load() }
    const timer = setInterval(again, POLL_MS)
    document.addEventListener('visibilitychange', again)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', again) }
  }, [load])

  async function act(computer: OwnComputer, work: () => Promise<unknown>, fallback: string) {
    setBusy(computer.id)
    setError(null)
    try {
      await work()
      await load()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : fallback)
    } finally {
      setBusy(null)
    }
  }

  // The desktop app with its own server: the computer it runs on.
  const isHere = services?.here === 'computer'
  if (list === null || (!list.can_connect && list.data.length === 0)) return null
  return (
    <VStack gap={2} role="group" aria-label="Your computers">
      <HStack gap={2} vAlign="center">
        <StackItem size="fill"><Text type="label" weight="medium">Your computers</Text></StackItem>
        {list.can_connect && <Button label="Connect a computer" size="sm" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => setConnecting(true)} />}
      </HStack>
      {error !== null && <Banner status="error" title={error} />}
      {list.away.length > 0 && <Banner status="warning" title={`${list.away.join(', ')} did not answer, so its computers are not listed.`} />}
      {(isHere || list.data.length > 0) && (
        <CardGrid label="Your computers" layout="rows">
          {isHere && <EntityCard title="This computer" leading={<IconTile icon={ComputerDesktopIcon} hue="teal" />} />}
          {list.data.map((computer) => (
            <EntityCard
              key={computer.id}
              title={computer.name}
              leading={<IconTile icon={ComputerDesktopIcon} hue={computer.connected ? 'blue' : 'slate'} />}
              dimmed={busy === computer.id}
              trailing={
                <HStack gap={2} vAlign="center">
                  <StatusDot variant={computer.connected ? 'success' : 'neutral'} label={computer.connected ? 'Connected' : 'Not connected'} />
                  <MoreMenu
                    label={`More options for ${computer.name}`}
                    size="sm"
                    alignment="end"
                    items={[
                      ...(computer.windows.length > 0 ? [{ label: 'Stop sharing', onClick: () => void act(computer, () => api.stopOwnComputer(computer.id), `Could not stop sharing from ${computer.name}.`) }] : []),
                      { label: 'Remove', variant: 'destructive' as const, onClick: () => setRemoving(computer) },
                    ]}
                  />
                </HStack>
              }
            >
              <Text type="supporting" color="secondary">{sharedWords(computer)}</Text>
            </EntityCard>
          ))}
        </CardGrid>
      )}
      {isConnecting && <ConnectComputerDialog services={services?.data ?? []} known={list.data} onClose={() => setConnecting(false)} onConnected={() => void load()} />}
      <AlertDialog
        isOpen={removing !== null}
        onOpenChange={(open: boolean) => !open && setRemoving(null)}
        title={`Remove ${removing?.name ?? 'this computer'}?`}
        description="Agents can no longer use its windows. Connecting it again needs a new code."
        actionLabel="Remove"
        onAction={() => {
          const computer = removing
          setRemoving(null)
          if (computer !== null) void act(computer, () => api.removeOwnComputer(computer.id), `Could not remove ${computer.name}.`)
        }}
      />
    </VStack>
  )
}
