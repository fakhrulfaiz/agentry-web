'use client'

/**
 * A bot's computer in two questions: where (this machine or a sandbox service), then which computer there
 * (shared, its own, a desktop, or one you pick, with who else uses it); and how that computer is right now.
 */
import { CHOOSE_FOLDER, chooseFolder, chooseFolderEntry, chooseFolderOffered } from '@/ui/shared/choose-folder'
import { Banner } from '@astryxdesign/core/Banner'
import { HStack } from '@astryxdesign/core/HStack'
import { SelectableCard } from '@astryxdesign/core/SelectableCard'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { ComputerDesktopIcon, CpuChipIcon, CubeTransparentIcon, ServerIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import type { Bot, BotComputer, BotComputerKind, SandboxEnvironment } from '@/api/types'
import { IconTile } from '@/ui/shared/IconTile'
import { environmentName } from '@/ui/sandboxes/format'
import { locationOf, type Location } from '@/sandboxes/services'
import { WhereField } from '@/ui/sandboxes/WhereField'
import { useState } from 'react'
import { SHARED_WARNING, botLocations, computerChoices, computerLocation, computerOf, computerStateText } from './computer'

const ICONS = { shared: UserGroupIcon, own: CpuChipIcon, desktop: ComputerDesktopIcon, sandbox: CubeTransparentIcon, server: ServerIcon } as const
const HUES = { shared: 'amber', own: 'blue', desktop: 'violet', sandbox: 'teal', server: 'slate' } as const

/** The other bots that work in each sandbox, by sandbox id. */
export function sharersBySandbox(bot: Bot, bots: readonly Bot[]): Map<string, string[]> {
  const map = new Map<string, string[]>()
  for (const other of bots) {
    if (other.id === bot.id) continue
    const computer = computerOf(other)
    if ((computer.kind !== 'sandbox' && computer.kind !== 'shared') || !computer.environment_id) continue
    map.set(computer.environment_id, [...(map.get(computer.environment_id) ?? []), other.name])
  }
  return map
}

export function BotComputerSection({ bot, bots, locations: everywhere, kind, environmentId, serviceId, onChange, sandboxes, row, onFolderMade, onFolderError }: {
  bot: Bot
  bots: readonly Bot[]
  locations: readonly Location[]
  kind: BotComputerKind
  environmentId: string
  /** The sandbox service of a shared, own or desktop computer. */
  serviceId: string | undefined
  onChange(next: { kind: BotComputerKind; environmentId: string; serviceId: string | undefined }): void
  /** Your sandboxes a chat can run in; `null` while they have not loaded. */
  sandboxes: SandboxEnvironment[] | null
  /** The bot's row in the computers list, when the API has one. */
  row: BotComputer | undefined
  /** "Choose a folder" made this environment on the person's computer: add it to `sandboxes`. */
  onFolderMade?(environment: SandboxEnvironment): void
  onFolderError?(message: string): void
}) {
  const locations = botLocations(everywhere)
  // "A sandbox you choose" says nothing about where until one is picked.
  const [picked, setPicked] = useState<string | null>(null)
  const current = computerLocation({ kind, environment_id: environmentId || null, ...(serviceId === undefined ? {} : { service_id: serviceId }) }, locations, sandboxes)
  const at = locations.find((l) => l.id === picked) ?? current
  const choices = computerChoices(at)
  const offered = sandboxes?.filter((env) => at === undefined || locationOf(env, locations)?.id === at.id) ?? []
  const move = (id: string) => {
    const next = locations.find((l) => l.id === id)
    if (next === undefined) return
    setPicked(id)
    const kinds = computerChoices(next)
    onChange({ kind: kinds.find((choice) => choice.kind === kind)?.kind ?? kinds[0]!.kind, environmentId: '', serviceId: next.serviceId })
  }
  const sharers = sharersBySandbox(bot, bots)
  const saved = computerOf(bot)
  const before = computerLocation(saved, locations, sandboxes)
  const isGone = at === undefined && kind !== 'sandbox'
  const stateLine = row === undefined ? null : computerStateText(row.kind, row.state)
  return (
    <VStack gap={3}>
      {locations.length > 1 && <WhereField locations={locations} value={at?.id} onChange={move} />}
      {isGone && <Banner status="error" title="Its sandbox service is not connected." />}
      {before !== undefined && at !== undefined && before.id !== at.id && saved.environment_id !== null && saved.kind !== 'sandbox' && <Banner status="warning" title={`Its files on ${before.name} stay there.`} />}
      {choices.length > 1 && <VStack gap={2} role="radiogroup" aria-label="Where it works">
        {choices.map((choice) => (
          <SelectableCard
            key={choice.kind}
            label={choice.title}
            isSelected={kind === choice.kind}
            onChange={(on) => on && onChange({ kind: choice.kind, environmentId, serviceId: at?.serviceId })}
            padding={3}
          >
            <HStack gap={3} vAlign="start">
              <IconTile icon={ICONS[choice.kind]} hue={HUES[choice.kind]} size="sm" />
              <VStack gap={0.5}>
                <Text weight="medium">{choice.title}</Text>
                <Text type="supporting" color="secondary">{choice.blurb}</Text>
              </VStack>
            </HStack>
          </SelectableCard>
        ))}
      </VStack>}
      {kind === 'shared' && <Banner status="warning" title={SHARED_WARNING} />}
      {kind === 'sandbox' && (
        <Selector
          label={at?.provider === 'host' ? 'Folder' : 'Sandbox'}
          placeholder={at?.provider === 'host' ? 'Pick a folder' : 'Pick a sandbox'}
          value={environmentId === '' ? undefined : environmentId}
          onChange={(value) => {
            if (value !== CHOOSE_FOLDER) return onChange({ kind, environmentId: value ?? '', serviceId })
            void chooseFolder().then((chosen) => {
              if ('environment' in chosen) {
                onFolderMade?.(chosen.environment)
                onChange({ kind, environmentId: chosen.environment.id, serviceId })
              } else if ('error' in chosen) onFolderError?.(chosen.error)
            })
          }}
          options={[
            ...offered.map((env) => {
              const others = sharers.get(env.id)
              return {
                value: env.id,
                label: environmentName(env),
                ...(others === undefined ? {} : { description: `Also used by ${others.join(', ')}` }),
              }
            }),
            ...(at?.provider !== 'sandbox' && chooseFolderOffered(sandboxes) ? [{ value: CHOOSE_FOLDER, label: chooseFolderEntry.name }] : []),
            ...(environmentId !== '' && sandboxes !== null && !sandboxes.some((env) => env.id === environmentId)
              ? [{ value: environmentId, label: 'Removed sandbox' }]
              : []),
          ]}
        />
      )}
      {stateLine !== null && saved.kind === row?.kind && !(kind === 'server' && at?.provider === 'host') && (
        <HStack gap={2} vAlign="center">
          <Text type="supporting" color="secondary">Now:</Text>
          <Text type="supporting">{stateLine}</Text>
        </HStack>
      )}
    </VStack>
  )
}
