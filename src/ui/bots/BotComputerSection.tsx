'use client'

/**
 * A bot's computer, in plain words: its own, a desktop, a sandbox you pick (with who else
 * uses it) or this server; and how that computer is right now.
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
import { SHARED_WARNING, computerChoices, computerOf, computerStateText, kindHere } from './computer'
import { useComputerPlaces } from './use-computer-places'
import { Button } from '@astryxdesign/core/Button'
import { desktopAction, useInDesktopApp } from '@/ui/shared/choose-folder'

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

export function BotComputerSection({ bot, bots, kind: chosenKind, environmentId, onChange, sandboxes, row, onFolderMade, onFolderError }: {
  bot: Bot
  bots: readonly Bot[]
  kind: BotComputerKind
  environmentId: string
  onChange(next: { kind: BotComputerKind; environmentId: string }): void
  /** Your sandboxes a chat can run in; `null` while they have not loaded. */
  sandboxes: SandboxEnvironment[] | null
  /** The bot's row in the computers list, when the API has one. */
  row: BotComputer | undefined
  /** "Choose a folder" made this environment on the person's computer: add it to `sandboxes`. */
  onFolderMade?(environment: SandboxEnvironment): void
  onFolderError?(message: string): void
}) {
  const places = useComputerPlaces()
  const inApp = useInDesktopApp()
  const kind = kindHere(chosenKind, places)
  const choices = computerChoices(places)
  const sharers = sharersBySandbox(bot, bots)
  const saved = computerOf(bot)
  const stateLine = row === undefined ? null : computerStateText(row.kind, row.state)
  return (
    <VStack gap={3}>
      <VStack gap={2} role="radiogroup" aria-label="Computer">
        {choices.map((choice) => (
          <SelectableCard
            key={choice.kind}
            label={choice.title}
            isSelected={kind === choice.kind}
            onChange={(on) => on && onChange({ kind: choice.kind, environmentId })}
            isDisabled={choice.needsSandbox === true}
            padding={3}
          >
            <HStack gap={3} vAlign="start">
              <IconTile icon={ICONS[choice.kind]} hue={HUES[choice.kind]} size="sm" />
              <VStack gap={0.5}>
                <Text weight="medium">{choice.title}</Text>
                <Text type="supporting" color="secondary">{choice.needsSandbox ? 'Needs a sandbox service' : choice.blurb}</Text>
              </VStack>
            </HStack>
          </SelectableCard>
        ))}
      </VStack>
      {inApp && choices.some((choice) => choice.needsSandbox) && <HStack><Button label="Connect a sandbox service" size="sm" variant="ghost" onClick={() => desktopAction('sandbox')} /></HStack>}
      {kind === 'shared' && <Banner status="warning" title={SHARED_WARNING} />}
      {kind === 'sandbox' && (
        <Selector
          label="Sandbox"
          placeholder="Pick a sandbox"
          value={environmentId === '' ? undefined : environmentId}
          onChange={(value) => {
            if (value !== CHOOSE_FOLDER) return onChange({ kind, environmentId: value ?? '' })
            void chooseFolder().then((chosen) => {
              if ('environment' in chosen) {
                onFolderMade?.(chosen.environment)
                onChange({ kind, environmentId: chosen.environment.id })
              } else if ('error' in chosen) onFolderError?.(chosen.error)
            })
          }}
          options={[
            ...(sandboxes ?? []).map((env) => {
              const others = sharers.get(env.id)
              return {
                value: env.id,
                label: environmentName(env),
                ...(others === undefined ? {} : { description: `Also used by ${others.join(', ')}` }),
              }
            }),
            ...(chooseFolderOffered(sandboxes) ? [{ value: CHOOSE_FOLDER, label: chooseFolderEntry.name }] : []),
            ...(environmentId !== '' && sandboxes !== null && !sandboxes.some((env) => env.id === environmentId)
              ? [{ value: environmentId, label: 'Removed sandbox' }]
              : []),
          ]}
        />
      )}
      {stateLine !== null && saved.kind === row?.kind && !(kind === 'server' && places.here) && (
        <HStack gap={2} vAlign="center">
          <Text type="supporting" color="secondary">Now:</Text>
          <Text type="supporting">{stateLine}</Text>
        </HStack>
      )}
    </VStack>
  )
}
