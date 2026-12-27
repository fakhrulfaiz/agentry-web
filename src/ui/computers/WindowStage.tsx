'use client'

/** One shared window of the person's own computer, live, with its controls in a bar and Full screen: for a panel beside a chat. */
import { Banner } from '@astryxdesign/core/Banner'
import { Text } from '@astryxdesign/core/Text'
import { radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import type { OwnComputer, SharedWindow } from '@/api/types'
import { FullscreenFrame } from '@/ui/shared/FullscreenFrame'
import { useWindowScreen } from './window-screen'

const styles = stylex.create({
  stage: { position: 'relative', inlineSize: '100%', overflow: 'hidden', backgroundColor: '#000' },
  beside: { aspectRatio: '16 / 10', borderRadius: radiusVars['--radius-container'] },
  full: { blockSize: '100%' },
})

/** Give it the window's id as its `key`. */
export function WindowStage({ computer, shown, take, onOpen }: { computer: OwnComputer; shown: SharedWindow; take: boolean; onOpen(next: SharedWindow, withControl: boolean): void }) {
  const screen = useWindowScreen({ computer, shown, take, onOpen })
  const controls = <>{screen.dialogButtons}{screen.keyboardButton}{screen.controlButton}</>
  return (
    <>
      {screen.problem !== '' && <Banner status="warning" title={screen.problem} />}
      <FullscreenFrame stretch lockKeys={screen.isOn} bar={controls} note={<Text type="supporting" color="secondary" role="status">{screen.words}</Text>}>
        {(isFull) => <div {...stylex.props(styles.stage, isFull ? styles.full : styles.beside)}>{screen.stage}</div>}
      </FullscreenFrame>
    </>
  )
}
