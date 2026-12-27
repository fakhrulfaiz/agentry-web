'use client'

/** One of the person's own computers: a window it shares, or its whole screen, live, with Take control. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { Selector } from '@astryxdesign/core/Selector'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import { VStack } from '@astryxdesign/core/VStack'
import { ArrowsPointingOutIcon, ChevronLeftIcon, ComputerDesktopIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useState } from 'react'
import type { OwnComputer, SharedWindow } from '@/api/types'
import { useOwnComputers } from '@/computers/use-own-computers'
import { useSectionHref } from '@/ui/shell/section-href'
import { TopBar } from '@/ui/shell/TopBar'
import { useIsPhone } from '@/ui/shell/use-is-phone'
import { FullscreenFrame } from '@/ui/shared/FullscreenFrame'
import { useWindowScreen, windowName } from './window-screen'

const POLL_MS = 3_000

const styles = stylex.create({
  page: { blockSize: '100%', minBlockSize: 0 },
  frame: { minBlockSize: 0 },
  stage: { position: 'relative', flexGrow: 1, minBlockSize: 0, blockSize: '100%', overflow: 'hidden', backgroundColor: '#000' },
  inset: { marginInline: { default: 16, '@media (width < 768px)': 0 }, marginBlockEnd: { default: 16, '@media (width < 768px)': 0 }, borderRadius: { default: radiusVars['--radius-container'], '@media (width < 768px)': 0 } },
  picker: { minInlineSize: 0, maxInlineSize: 420 },
  bottom: { borderBlockStartWidth: 1, borderBlockStartStyle: 'solid', borderBlockStartColor: colorVars['--color-border'] },
})

export function SharedWindowPage({ computerId }: { computerId: string }) {
  const href = useSectionHref()
  const { list, failed } = useOwnComputers(POLL_MS)

  const computer = list?.data.find((one) => one.id === computerId)
  const shared = computer === undefined ? [] : allShared(computer)
  if (computer !== undefined && computer.connected && shared.length > 0) return <Windows computer={computer} shared={shared} />
  return (
    <VStack xstyle={styles.page}>
      <TopBar title={computer?.name ?? 'Your computer'} menu={[]} />
      <VStack vAlign="center" hAlign="center" height="100%" padding={4}>
        {list === null && !failed ? <Spinner label="Loading" /> : (
          <EmptyState
            icon={<Icon icon={ComputerDesktopIcon} />}
            title={computer === undefined ? (failed ? 'Agentry does not answer' : 'This computer is not connected') : computer.connected ? 'Shares nothing' : 'Not connected'}
            description={computer === undefined ? undefined : computer.connected ? 'Tick a window, or your whole screen, in Agentry Link on that computer.' : 'Open Agentry Link on that computer.'}
            actions={<Button label="Back to Sandboxes" href={href('/sandboxes')} />}
          />
        )}
      </VStack>
    </VStack>
  )
}

/** Its windows, then its whole screens. */
const allShared = (computer: OwnComputer): SharedWindow[] => [
  ...computer.windows,
  ...(computer.screens ?? []).map((one) => ({ id: one.id, title: one.title, app: '', minimized: false, isScreen: true })),
]

function Windows({ computer, shared }: { computer: OwnComputer; shared: readonly SharedWindow[] }) {
  const first = shared.find((one) => !one.minimized && one.parent === undefined) ?? shared[0]!
  const [picked, setPicked] = useState<SharedWindow>(first)
  /** Take control at once: the person had it in the window this one belongs to. */
  const [take, setTake] = useState(false)
  const shown = shared.find((one) => one.id === picked.id) ?? picked
  const open = useCallback((next: SharedWindow, withControl: boolean) => { setTake(withControl); setPicked(next) }, [])
  return <LiveWindow key={shown.id} computer={computer} shared={shared} shown={shown} take={take} onOpen={open} />
}

function LiveWindow({ computer, shared, shown, take, onOpen }: { computer: OwnComputer; shared: readonly SharedWindow[]; shown: SharedWindow; take: boolean; onOpen(next: SharedWindow, withControl: boolean): void }) {
  const href = useSectionHref()
  const isPhone = useIsPhone()
  const screen = useWindowScreen({ computer, shown, take, onOpen })
  const status = <Text type="supporting" color="secondary" role="status">{screen.words}</Text>
  const picker = (
    <Selector
      label={`Window of ${computer.name}`}
      isLabelHidden
      size="sm"
      value={shown.id}
      options={(shared.some((one) => one.id === shown.id) ? shared : [shown, ...shared]).map((one) => ({ value: one.id, label: windowName(one) }))}
      onChange={(id) => { const next = shared.find((one) => one.id === id); if (next !== undefined) onOpen(next, false) }}
    />
  )
  const back = <IconButton label="Back to Sandboxes" icon={<Icon icon={ChevronLeftIcon} size="sm" />} size="sm" variant="ghost" href={href('/sandboxes')} />
  return (
    <VStack xstyle={styles.page}>
      <FullscreenFrame
        fill
        stretch
        lockKeys={screen.isOn}
        bar={<>{screen.dialogButtons}{screen.controlButton}</>}
        header={(fill) => (
          <>
            <TopBar
              title={isPhone ? picker : (
                <HStack gap={2} vAlign="center">
                  {back}
                  <Text weight="medium" maxLines={1}>{computer.name}</Text>
                  <StackItem size="fill" xstyle={styles.picker}>{picker}</StackItem>
                </HStack>
              )}
              end={(
                <>
                  {status}
                  {screen.dialogButtons}
                  {screen.controlButton}
                  {screen.canFill && <IconButton label="Full screen" tooltip="Full screen" icon={<Icon icon={ArrowsPointingOutIcon} size="sm" />} size="sm" variant="ghost" isDisabled={!screen.isLive} onClick={fill} />}
                </>
              )}
              menu={[{ label: 'All computers', href: href('/sandboxes') }]}
            />
            {screen.problem !== '' && <Banner status="warning" title={screen.problem} />}
          </>
        )}
      >
        {(isFull) => (
          <div {...stylex.props(styles.stage, !isFull && styles.inset)}>
            {screen.stage}
          </div>
        )}
      </FullscreenFrame>
      {isPhone && (
        <HStack gap={2} vAlign="center" padding={2} xstyle={styles.bottom}>
          <StackItem size="fill">{status}</StackItem>
          {screen.dialogButtons}
          {screen.keyboardButton}
          {screen.controlButton}
        </HStack>
      )}
    </VStack>
  )
}
