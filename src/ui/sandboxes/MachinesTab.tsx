'use client'

/**
 * The Machines tab: where sandboxes can run. Everyone sees the machines read-only. An admin can add, edit,
 * make default, turn off and remove them, and set the sandbox limits. `children` are the "what each kind
 * gives you" cards shown below.
 */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { NumberInput } from '@astryxdesign/core/NumberInput'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { CircleStackIcon, CloudIcon, CommandLineIcon, CpuChipIcon, ServerIcon, ServerStackIcon } from '@heroicons/react/24/outline'
import { type ReactNode, useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { AllowedBrowser, LimitValues, Machine, Me, SandboxLimits, SandboxPlace } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { CardGrid, EntityCard, Fact } from '@/ui/cards/EntityCard'
import { IconTile, type TileIcon } from '@/ui/shared/IconTile'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { AllowedBrowsersEditor } from './BrowserChoice'
import { AddMachineDialog } from './AddMachineDialog'
import { EditMachineDialog } from './EditMachineDialog'
import { gpuLabel, machineKindTitle, machineReason } from './format'

/** What a row shows; an admin's machine and a place from the providers data both fit. */
interface Row {
  id: string
  name: string
  kind: string
  available: boolean
  reason?: string
  default: boolean
  enabled: boolean
  gpus?: number
  sandboxes?: number
}
const fromPlace = (p: SandboxPlace): Row => ({ id: p.id, name: p.name, kind: p.kind, available: p.available, reason: p.reason, default: p.default, enabled: true, gpus: p.gpus?.count })
const fromMachine = (m: Machine): Row => ({ id: m.id, name: m.name, kind: m.kind, available: m.available, reason: m.reason, default: m.default, enabled: m.enabled, gpus: m.gpus?.count, sandboxes: m.sandboxes })

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1) + (/[.!?]$/.test(text) ? '' : '.')

const KIND_LOOK: Record<string, { icon: TileIcon; hue: 'teal' | 'orange' | 'blue' | 'violet' }> = {
  docker: { icon: ServerIcon, hue: 'teal' },
  'docker-ssh': { icon: ServerStackIcon, hue: 'teal' },
  'ssh-machine': { icon: CommandLineIcon, hue: 'orange' },
  e2b: { icon: CloudIcon, hue: 'blue' },
}

const LIMIT_FIELDS: Array<{ key: keyof Omit<LimitValues, 'owners'>; title: string; help: string }> = [
  { key: 'maxPerOwner', title: 'Sandboxes per person', help: 'Most sandboxes one person can have, running or stopped.' },
  { key: 'maxRunningPerOwner', title: 'Running at once per person', help: 'Most one person can have running together.' },
  { key: 'maxTotal', title: 'Sandboxes in total', help: 'Most across everyone.' },
  { key: 'maxRunningTotal', title: 'Running at once in total', help: 'Most running together across everyone.' },
  { key: 'maxCreatesPerHour', title: 'New sandboxes per hour', help: 'How often one person can create or reset sandboxes.' },
  { key: 'maxCpus', title: 'CPUs per sandbox', help: 'The most a template can ask for.' },
  { key: 'maxMemoryMb', title: 'Memory per sandbox (MB)', help: 'The most a template can ask for.' },
]

function DesktopBrowsers() {
  const [saved, setSaved] = useState<AllowedBrowser[] | null>(null)
  const [choice, setChoice] = useState<AllowedBrowser[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const fail = (err: unknown, fallback: string) => {
    if (isSignedOut(err)) return goToLogin()
    setError(err instanceof ApiError ? err.message : fallback)
  }
  useEffect(() => {
    api.getDesktopSettings().then((d) => { setSaved(d.allowed_browsers); setChoice(d.allowed_browsers) }, (err: unknown) => fail(err, 'Could not load the desktop settings.'))
  }, [])
  const save = async () => {
    setBusy(true)
    try {
      const d = await api.saveDesktopSettings({ allowed_browsers: choice })
      setSaved(d.allowed_browsers); setChoice(d.allowed_browsers); setError(null)
    } catch (err) { fail(err, 'Could not save the browsers.') } finally { setBusy(false) }
  }
  if (saved === null) return error ? <Banner status="error" title={error} /> : null
  const same = choice.length === saved.length && choice.every((b) => saved.includes(b))
  return (
    <VStack gap={2}>
      <Heading level={2} type="display-3">Browsers desktops may use</Heading>
      <Text type="supporting" color="secondary">Desktops can then choose them. Each one downloads its browser from the vendor once (about a minute); the vendors’ terms apply. Chrome and Edge: Intel and AMD machines only. Chromium is always there.</Text>
      {error !== null && <Banner status="error" title={error} />}
      <AllowedBrowsersEditor value={choice} onChange={setChoice} />
      <HStack gap={2} hAlign="end">
        <Button label="Save browsers" variant="primary" isDisabled={same} isLoading={busy} onClick={() => void save()} />
      </HStack>
    </VStack>
  )
}

function Limits() {
  const [data, setData] = useState<SandboxLimits | null>(null)
  const [draft, setDraft] = useState<Partial<LimitValues>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const apply = (next: SandboxLimits) => { setData(next); setDraft({}); setError(null) }
  const fail = (err: unknown, fallback: string) => {
    if (isSignedOut(err)) return goToLogin()
    setError(err instanceof ApiError ? err.message : fallback)
  }
  useEffect(() => {
    api.getSandboxLimits().then(apply, (err: unknown) => fail(err, 'Could not load the limits.'))
  }, [])

  if (!data) return error ? <Banner status="error" title={error} /> : null
  const dirty = LIMIT_FIELDS.some(({ key }) => draft[key] !== undefined && draft[key] !== data.limits[key])
  const customised = Object.keys(data.overrides).length > 0
  const run = async (action: () => Promise<SandboxLimits>, fallback: string) => {
    setBusy(true)
    try { apply(await action()) } catch (err) { fail(err, fallback) } finally { setBusy(false) }
  }

  return (
    <VStack gap={2}>
      <Heading level={2} type="display-3">Limits</Heading>
      <Text type="supporting" color="secondary">How much people can run. Changes apply at once and win over the server settings until you reset them.</Text>
      {error !== null && <Banner status="error" title={error} />}
      <SettingList label="Sandbox limits">
        {LIMIT_FIELDS.map(({ key, title, help }) => (
          <SettingRow
            key={key}
            title={title}
            description={help}
            control={<NumberInput label={title} isLabelHidden min={0} step={1} value={draft[key] ?? data.limits[key]} onChange={(v) => setDraft((d) => ({ ...d, [key]: v }))} />}
          />
        ))}
      </SettingList>
      <HStack gap={2} hAlign="end">
        <Button label="Reset to defaults" variant="ghost" isDisabled={busy || !customised} onClick={() => void run(() => api.resetSandboxLimits(), 'Could not reset the limits.')} />
        <Button
          label="Save limits"
          variant="primary"
          isDisabled={!dirty}
          isLoading={busy}
          onClick={() => void run(() => api.saveSandboxLimits({ ...data.overrides, ...draft }), 'Could not save the limits.')}
        />
      </HStack>
    </VStack>
  )
}

export function MachinesTab({ me, places, onChanged, children }: { me: Me | null; places: SandboxPlace[]; onChanged(): void; children?: ReactNode }) {
  const manage = Boolean(me?.is_admin && me.can_manage_machines)
  const [machines, setMachines] = useState<Machine[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Machine | null>(null)
  const [removing, setRemoving] = useState<Machine | null>(null)

  const fail = (err: unknown, fallback: string) => {
    if (isSignedOut(err)) return goToLogin()
    setError(err instanceof ApiError ? err.message : fallback)
  }
  const reload = useCallback(() => {
    api.listMachines().then((page) => { setMachines(page.data); setError(null) }, (err: unknown) => fail(err, 'Could not load the machines.'))
  }, [])
  useEffect(() => { if (manage) reload() }, [manage, reload])
  const changed = () => { reload(); onChanged() }

  async function change(machine: Machine, update: Parameters<typeof api.updateMachine>[1], fallback: string) {
    setError(null)
    try { await api.updateMachine(machine.id, update); changed() } catch (err) { fail(err, fallback) }
  }
  async function remove() {
    const machine = removing
    setRemoving(null)
    if (!machine) return
    try { await api.removeMachine(machine.id); changed() } catch (err) { fail(err, `Could not remove ${machine.name}.`) }
  }

  const rows = manage && machines ? machines.map(fromMachine) : places.map(fromPlace)
  const byId = new Map((machines ?? []).map((m) => [m.id, m]))

  return (
    <VStack gap={5}>
      <VStack gap={3}>
        <HStack gap={3} vAlign="center" wrap="wrap">
          <StackItem size="fill">
            <VStack gap={0.5}>
              <Heading level={2} type="display-3">Machines</Heading>
              <Text type="supporting" color="secondary">The computers sandboxes can run on.</Text>
            </VStack>
          </StackItem>
          {manage && <Button label="Add a machine" variant="primary" onClick={() => setAdding(true)} />}
        </HStack>
        {me?.is_admin && !me.can_manage_machines && (
          <Banner
            status="info"
            title="Machines cannot be managed from here yet."
            description="Set AGENTRY_SANDBOX_ADMIN_KEY on the Agentry API to the sandbox service's admin key, then restart it. Until then you can see the machines but not change them."
          />
        )}
        {error !== null && <Banner status="error" title={error} endContent={manage ? <Button label="Retry" size="sm" onClick={reload} /> : undefined} />}
        {rows.length > 0 && (
          <CardGrid label="Machines" layout="compact">
            {rows.map((row) => {
              const machine = byId.get(row.id)
              const look = KIND_LOOK[row.kind] ?? { icon: CircleStackIcon, hue: 'blue' as const }
              const menu = machine && manage ? [
                ...(machine.kind !== 'docker' ? [{ label: 'Edit', onClick: () => setEditing(machine) }] : []),
                ...(!machine.default ? [{ label: 'Make default', onClick: () => void change(machine, { default: true }, `Could not make ${machine.name} the default.`) }] : []),
                { label: machine.enabled ? 'Turn off' : 'Turn on', onClick: () => void change(machine, { enabled: !machine.enabled }, `Could not turn ${machine.name} ${machine.enabled ? 'off' : 'on'}.`) },
                ...(machine.kind !== 'docker' ? [{ label: 'Remove', variant: 'destructive' as const, onClick: () => setRemoving(machine) }] : []),
              ] : []
              const status = !row.enabled ? 'Off' : row.available ? 'Available' : 'Unavailable'
              return (
                <EntityCard
                  key={row.id}
                  title={row.name}
                  dimmed={!row.enabled}
                  leading={<IconTile icon={look.icon} hue={row.available && row.enabled ? look.hue : 'slate'} size="sm" />}
                  trailing={menu.length > 0 ? <MoreMenu label={`More options for ${row.name}`} size="sm" alignment="end" items={menu} /> : undefined}
                  footer={
                    <>
                      <HStack gap={1.5} vAlign="center">
                        <StatusDot variant={row.enabled && row.available ? 'success' : row.enabled ? 'error' : 'neutral'} label={status} />
                        <Text type="supporting" color="secondary">{status}</Text>
                      </HStack>
                      {row.default && <Text type="supporting" color="secondary">Default</Text>}
                      {gpuLabel(row.gpus) && <Fact icon={<Icon icon={CpuChipIcon} size="sm" color="secondary" />}>{gpuLabel(row.gpus)}</Fact>}
                      {row.sandboxes !== undefined && <Fact icon={<Icon icon={CircleStackIcon} size="sm" color="secondary" />}>{`${row.sandboxes} ${row.sandboxes === 1 ? 'sandbox' : 'sandboxes'}`}</Fact>}
                    </>
                  }
                >
                  <Text type="supporting" color="secondary">
                    {!row.enabled ? `${machineKindTitle(row.kind)}. Turned off.` : row.available ? machineKindTitle(row.kind) : `${machineKindTitle(row.kind)}. ${machineReason(row.reason ?? 'Not available right now.')}`}
                  </Text>
                </EntityCard>
              )
            })}
          </CardGrid>
        )}
      </VStack>
      {manage && <Limits />}
      {manage && <DesktopBrowsers />}
      {children}
      {manage && <AddMachineDialog isOpen={adding} onClose={() => setAdding(false)} onAdded={changed} />}
      {manage && <EditMachineDialog machine={editing} onClose={() => setEditing(null)} onSaved={changed} />}
      <AlertDialog
        isOpen={removing !== null}
        onOpenChange={(open: boolean) => !open && setRemoving(null)}
        title={`Remove ${removing?.name ?? 'this machine'}?`}
        description="Agentry forgets how to connect to it and its saved key. Nothing on the machine itself is deleted."
        actionLabel="Remove machine"
        onAction={() => void remove()}
      />
    </VStack>
  )
}
