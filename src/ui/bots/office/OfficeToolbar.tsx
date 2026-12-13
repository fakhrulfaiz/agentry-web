'use client'

/** The bar floating over the office, top left: the title, Walk, Find, Sound, Shortcuts and, when bots wait, a button to the next one. */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Text } from '@astryxdesign/core/Text'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { colorVars, radiusVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import { MagnifyingGlassIcon, QuestionMarkCircleIcon, SpeakerWaveIcon, SpeakerXMarkIcon, UserIcon, ViewColumnsIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { PageTitle } from '@/ui/shared/PageTitle'

const styles = stylex.create({
  bar: {
    position: 'absolute',
    insetBlockStart: spacingVars['--spacing-3'],
    insetInlineStart: spacingVars['--spacing-3'],
    maxInlineSize: 'calc(100% - 24px)',
    paddingBlock: spacingVars['--spacing-1'],
    paddingInline: spacingVars['--spacing-3'],
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
    borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-surface'],
    // Above the 3D name tags.
    zIndex: 100000000,
  },
})

export function OfficeToolbar({ isWalking, onWalkChange, onFind, isSoundOn, onSoundChange, onShortcuts, onKanban, needsCount, onNeeds, notice, children }: {
  isWalking: boolean
  onWalkChange(isWalking: boolean): void
  onFind(): void
  isSoundOn: boolean
  onSoundChange(isOn: boolean): void
  onShortcuts(): void
  /** Opens the Kanban panel; the button shows only when given. */
  onKanban?(): void
  /** Bots waiting for you. */
  needsCount: number
  onNeeds(): void
  /** A short line in the bar, such as "Nobody needs you". */
  notice: string | null
  /** More buttons at the end of the bar. */
  children?: React.ReactNode
}) {
  return (
    <HStack gap={3} vAlign="center" wrap="wrap" xstyle={styles.bar}>
      <PageTitle>Office</PageTitle>
      <HStack gap={1} vAlign="center">
        <ToggleButton isIconOnly label="Walk" size="sm" icon={<Icon icon={UserIcon} />} isPressed={isWalking} onPressedChange={onWalkChange} />
        <IconButton label="Find" size="sm" variant="ghost" icon={<Icon icon={MagnifyingGlassIcon} />} onClick={onFind} />
        <ToggleButton
          isIconOnly
          label="Sound"
          size="sm"
          icon={<Icon icon={isSoundOn ? SpeakerWaveIcon : SpeakerXMarkIcon} />}
          isPressed={isSoundOn}
          onPressedChange={onSoundChange}
        />
        {onKanban && <IconButton label="Kanban" size="sm" variant="ghost" icon={<Icon icon={ViewColumnsIcon} />} onClick={onKanban} />}
        <IconButton label="Shortcuts" size="sm" variant="ghost" icon={<Icon icon={QuestionMarkCircleIcon} />} onClick={onShortcuts} />
        {children}
      </HStack>
      {needsCount > 0 && <Button size="sm" variant="primary" label={needsCount === 1 ? '1 needs you' : `${needsCount} need you`} onClick={onNeeds} />}
      {notice && <HStack role="status"><Text type="supporting" color="secondary">{notice}</Text></HStack>}
    </HStack>
  )
}
