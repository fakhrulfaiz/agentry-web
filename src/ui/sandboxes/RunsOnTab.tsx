'use client'

/** The Runs on tab: this machine and the connected sandbox services, which one is the default, and each service's machines. */
import { Icon } from '@astryxdesign/core/Icon'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { ComputerDesktopIcon, CubeTransparentIcon, PlusIcon, ServerIcon } from '@heroicons/react/24/outline'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Me, SandboxEnvironment, SandboxPlace, SandboxService, SandboxServiceList } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { HERE, isLoopback, locationOf, type Location } from '@/sandboxes/services'
import { IconTile } from '@/ui/shared/IconTile'
import { useInDesktopApp } from '@/ui/shared/choose-folder'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { MachinesTab } from './MachinesTab'
import { NO_CHAT_HELPER, ServiceDialog } from './ServiceDialog'
import { askSetup, SetUpServiceDialog, type SetupState } from './SetUpService'

const countWords = (n: number) => `${n} ${n === 1 ? 'sandbox' : 'sandboxes'}`

export function RunsOnTab({ locations, services, environments, places, me, onServices, onChanged, children }: {
  locations: readonly Location[]
  /** `null` with an older API: the list is shown, nothing can be changed. */
  services: SandboxServiceList | null
  environments: readonly SandboxEnvironment[]
  places: readonly SandboxPlace[]
  me: Me | null
  onServices(list: SandboxServiceList): void
  onChanged(): void
  /** Under the machines. */
  children?: ReactNode
}) {
  const [dialog, setDialog] = useState<'new' | 'set-up' | 'start' | SandboxService | null>(null)
  const [removing, setRemoving] = useState<SandboxService | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const canManage = services?.can_manage === true
  const listed = services?.data ?? []
  // One service shows its machines at once; with several you pick whose.
  const shown = listed.find((s) => s.id === picked) ?? (listed.length === 1 ? listed[0] : undefined)

  // The app can run a service in this computer's Docker; not while its window shows another Agentry.
  const inApp = useInDesktopApp()
  const canSetUp = inApp && services?.here === 'computer'
  const [own, setOwn] = useState<string | undefined>(undefined)
  const readOwn = useCallback(() => { void askSetup<SetupState>('state').then((state) => setOwn(state?.address), () => undefined) }, [])
  useEffect(() => { if (canSetUp) readOwn() }, [canSetUp, readOwn])

  const act = async (id: string, work: () => Promise<SandboxServiceList>, fallback: string) => {
    setBusy(id)
    setError(null)
    try {
      onServices(await work())
      onChanged()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : fallback)
    } finally {
      setBusy(null)
    }
  }
  const makeDefault = (location: Location) => ({ label: 'Make default', onClick: () => void act(location.id, () => api.setSandboxDefault(location.serviceId ?? null), 'Could not change the default.') })

  const row = (location: Location) => {
    const service = listed.find((s) => s.id === location.serviceId)
    // An admin sees everyone's sandboxes on a service; others count their own.
    const count = service?.sandboxes ?? environments.filter((env) => locationOf(env, locations)?.id === location.id).length
    const isOwn = canSetUp && own !== undefined && service?.address === own
    const menu = [
      ...(canManage && !location.isDefault && (location.id === HERE || service !== undefined) ? [makeDefault(location)] : []),
      ...(service !== undefined && listed.length > 1 ? [{ label: 'Machines', onClick: () => setPicked(service.id) }] : []),
      ...(isOwn && !location.isDown ? [{ label: 'Stop', onClick: () => void act(location.id, async () => { await askSetup('stop'); return api.checkSandboxService(service!.id) }, 'Could not stop the sandbox service.') }] : []),
      ...(canManage && service !== undefined && !service.managed ? [
        { label: 'Name, address and key', onClick: () => setDialog(service) },
        { type: 'divider' as const },
        { label: 'Remove', variant: 'destructive' as const, onClick: () => setRemoving(service) },
      ] : []),
    ]
    const status = location.isDown ? 'Not reachable' : location.hasNoChat ? 'No chats' : 'Ready'
    // A key of its own service on this computer is for this computer alone.
    const whose = service?.only_you === true ? 'Only you' : service?.key === undefined || isOwn ? undefined : service.key.kind === 'service' ? 'Can act for everyone' : `Belongs to ${service.key.owner}`
    const detail = [service?.address, countWords(count), whose].filter(Boolean).join(' · ')
    const isTooStrong = canSetUp && !isOwn && !location.isDown && service?.key?.kind === 'service' && !isLoopback(service.address ?? '')
    return (
      <SettingRow
        key={location.id}
        media={<IconTile icon={location.provider === 'host' ? ComputerDesktopIcon : location.provider === 'local' ? ServerIcon : CubeTransparentIcon} hue={location.isDown ? 'slate' : location.id === HERE ? 'teal' : 'blue'} size="sm" />}
        title={location.name}
        description={detail}
        control={
          <HStack gap={3} vAlign="center">
            {location.isDefault && <Text type="supporting" color="secondary">Default</Text>}
            <HStack gap={1.5} vAlign="center">
              <StatusDot variant={location.isDown ? 'error' : location.hasNoChat ? 'warning' : 'success'} label={status} />
              <Text type="supporting" color="secondary">{status}</Text>
            </HStack>
            {location.isDown && isOwn && <Button label="Start" size="sm" onClick={() => setDialog('start')} />}
            {location.isDown && service !== undefined && !isOwn && <Button label="Try again" size="sm" isLoading={busy === location.id} onClick={() => void act(location.id, () => api.checkSandboxService(service.id), 'Could not check the sandbox service.')} />}
            {menu.length > 0 && <MoreMenu label={`More for ${location.name}`} size="sm" alignment="end" isDisabled={busy === location.id} items={menu} />}
          </HStack>
        }
      >
        {location.isDown && location.reason !== undefined ? <Banner status="error" title={location.reason} /> : location.hasNoChat ? <Banner status="warning" title={NO_CHAT_HELPER} /> : isTooStrong ? <Banner status="warning" title="This key can act for everyone who uses that service. Use an access key of your own on this computer." /> : undefined}
      </SettingRow>
    )
  }

  return (
    <VStack gap={5}>
      <VStack gap={3}>
        <HStack gap={3} vAlign="center" wrap="wrap">
          <StackItem size="fill"><Heading level={2}>{inApp ? 'Runs on' : 'Sandbox services'}</Heading></StackItem>
          {canManage && <Button label="Connect a sandbox service" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => setDialog(canSetUp ? 'set-up' : 'new')} />}
        </HStack>
        {error !== null && <Banner status="error" title={error} />}
        {locations.length > 0 && <SettingList label={inApp ? 'Runs on' : 'Sandbox services'}>{locations.map(row)}</SettingList>}
      </VStack>
      {(services === null || shown !== undefined) && (
        <MachinesTab
          key={shown?.id ?? 'all'}
          me={me !== null && shown !== undefined && !shown.managed ? null : me}
          title={listed.length > 1 && shown !== undefined ? `Machines of ${shown.name}` : 'Machines'}
          places={places.filter((place) => shown === undefined || place.service_id === undefined || place.service_id === shown.id)}
          onChanged={onChanged}
        />
      )}
      {children}
      {(dialog === 'set-up' || dialog === 'start') && (
        <SetUpServiceDialog
          key={dialog}
          start={dialog === 'start'}
          onClose={() => setDialog(null)}
          onManual={() => setDialog('new')}
          onDone={() => {
            readOwn()
            // The app connected it; ask again, or a stopped one would still read as not reachable.
            void act('set-up', async () => {
              const list = await api.listSandboxServices()
              const down = list.data.filter((one) => one.state === 'down')
              return down.length === 0 ? list : (await Promise.all(down.map((one) => api.checkSandboxService(one.id)))).at(-1)!
            }, 'Could not load the sandbox services.')
          }}
        />
      )}
      {dialog !== null && dialog !== 'set-up' && dialog !== 'start' && services !== null && <ServiceDialog service={dialog === 'new' ? null : dialog} here={services.here} onClose={() => setDialog(null)} onSaved={(list) => { onServices(list); onChanged() }} />}
      <AlertDialog
        isOpen={removing !== null}
        onOpenChange={(open: boolean) => !open && setRemoving(null)}
        title={`Remove ${removing?.name ?? ''}?`}
        description={(removing?.sandboxes ?? 0) > 0 ? `${countWords(removing?.sandboxes ?? 0)} on it cannot be used until you connect it again. Nothing on the service is deleted.` : 'Agentry forgets its address and key. Nothing on the service is deleted.'}
        actionLabel="Remove"
        onAction={() => { const gone = removing; setRemoving(null); if (gone) void act(gone.id, () => api.removeSandboxService(gone.id), 'Could not remove the sandbox service.') }}
      />
    </VStack>
  )
}
