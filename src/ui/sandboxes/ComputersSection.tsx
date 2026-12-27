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
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { OwnComputer, OwnComputerList, SandboxServiceList } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { CardGrid, EntityCard } from '@/ui/cards/EntityCard'
import { useCachedState } from '@/ui/page-cache'
import { IconTile } from '@/ui/shared/IconTile'
import { useSectionHref } from '@/ui/shell/section-href'
import { ConnectComputerDialog } from './ConnectComputerDialog'

const POLL_MS = 10_000

/** The windows shared now, in one line. */
export function sharedWords(computer: Pick<OwnComputer, 'connected' | 'windows' | 'screens'>): string {
  if (!computer.connected) return 'Not connected'
  const titles = [...(computer.screens ?? []).map((one) => one.title), ...computer.windows.map((window) => window.title || window.app)]
  if (titles.length === 0) return 'Shares nothing'
  return titles.length <= 3 ? titles.join(', ') : `${titles.slice(0, 3).join(', ')} and ${titles.length - 3} more`
}

const isSharing = (computer: OwnComputer): boolean => computer.windows.length + (computer.screens?.length ?? 0) > 0

export function ComputersSection({ services, here }: {
  services: SandboxServiceList | null
  /** The cards of the computer Agentry runs on, in the desktop app. */
  here?: ReactNode[]
}) {
  const [list, setList] = useCachedState<OwnComputerList>('sandboxes.computers')
  const href = useSectionHref()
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

  const own = list?.data ?? []
  const canConnect = list?.can_connect === true
  const hasHere = here !== undefined && here.length > 0
  if (!canConnect && own.length === 0 && !hasHere) return null
  return (
    <VStack gap={2} role="group" aria-label="Your computers">
      <HStack gap={2} vAlign="center">
        <StackItem size="fill"><Text type="label" weight="medium">Your computers</Text></StackItem>
        {canConnect && <Button label="Connect a computer" size="sm" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => setConnecting(true)} />}
      </HStack>
      {error !== null && <Banner status="error" title={error} />}
      {list !== null && list.away.length > 0 && <Banner status="warning" title={`${list.away.join(', ')} did not answer, so its computers are not listed.`} />}
      {(hasHere || own.length > 0) && (
        <CardGrid label="Your computers" layout="rows">
          {here}
          {own.map((computer) => (
            <EntityCard
              key={computer.id}
              title={computer.name}
              {...(computer.connected && isSharing(computer) ? { href: href(`/sandboxes/own/${encodeURIComponent(computer.id)}`) } : {})}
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
                      ...(isSharing(computer) ? [{ label: 'Stop sharing', onClick: () => void act(computer, () => api.stopOwnComputer(computer.id), `Could not stop sharing from ${computer.name}.`) }] : []),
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
      {isConnecting && <ConnectComputerDialog services={services?.data ?? []} known={own} onClose={() => setConnecting(false)} onConnected={() => void load()} />}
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
