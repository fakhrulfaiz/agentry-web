'use client'

/**
 * The Browser tab's one-row browser chrome: back, forward and reload, an address field the person can type in (an address
 * or words to search), the page's state, and control. Typing an address takes control first, so the agent waits; it picks
 * up from that page when control is handed back.
 */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Spinner } from '@astryxdesign/core/Spinner'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { TextInput } from '@astryxdesign/core/TextInput'
import { radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import { ArrowLeftIcon, ArrowPathIcon, ArrowRightIcon, ArrowTopRightOnSquareIcon, ArrowsPointingInIcon, ArrowsPointingOutIcon, GlobeAltIcon, LockClosedIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useState } from 'react'
import type { BrowserControl } from '@/chat/browser-input'
import type { BrowserAddress } from './browser-address'

export interface BrowserToolbarProps {
  address: BrowserAddress | null
  /** The page title, kept as a tooltip so it never pushes the URL off the row. */
  title?: string
  statusText: string
  isLive: boolean
  running: boolean
  controlStatus: BrowserControl['status']
  onTake: () => void
  onHandBack: () => void
  /** Opens what the person typed (an address or words to search). Absent: the field only shows the address. */
  onNavigate?: (typed: string) => void
  /** Back, forward and reload of the open page. Absent: no page to move in. */
  onHistory?: (action: 'back' | 'forward' | 'reload') => void
  /** Opens the live view large. */
  onExpand?: () => void
  /** Closes the large view (shown instead of Expand). */
  onCollapse?: () => void
}

const styles = stylex.create({
  row: { minWidth: 0 },
  field: { flexGrow: 1, minWidth: 0 },
  // The address reads as a browser's: a pill, not a form field.
  control: { borderRadius: radiusVars['--radius-full'] },
})

const shown = (address: BrowserAddress | null): string => address === null ? '' : address.href ?? address.host

/** A single fixed-height toolbar; the address takes what the buttons leave, controls never wrap. */
export function BrowserToolbar({ address, title, statusText, isLive, running, controlStatus, onTake, onHandBack, onNavigate, onHistory, onExpand, onCollapse }: BrowserToolbarProps) {
  const hasControl = controlStatus === 'on' || controlStatus === 'taking'
  // While the person types, the field is theirs; otherwise it follows the page.
  const [draft, setDraft] = useState<string | null>(null)
  const go = () => {
    if (draft === null || draft.trim() === '' || onNavigate === undefined) return
    onNavigate(draft)
    setDraft(null)
  }
  return (
    <HStack gap={1} vAlign="center" wrap="nowrap" padding={1} data-testid="browser-toolbar" xstyle={styles.row}>
      {onHistory && (
        <>
          <IconButton label="Back" tooltip="Back" variant="ghost" size="sm" icon={<Icon icon={ArrowLeftIcon} size="sm" />} onClick={() => onHistory('back')} />
          <IconButton label="Forward" tooltip="Forward" variant="ghost" size="sm" icon={<Icon icon={ArrowRightIcon} size="sm" />} onClick={() => onHistory('forward')} />
          <IconButton label="Reload" tooltip="Reload" variant="ghost" size="sm" icon={<Icon icon={ArrowPathIcon} size="sm" />} onClick={() => onHistory('reload')} />
        </>
      )}
      <HStack xstyle={styles.field} data-testid="browser-address" data-secure={address?.isSecure ? 'true' : 'false'}>
        <TextInput
          label={title ? `Address of ${title}` : 'Address'}
          isLabelHidden
          size="sm"
          width="100%"
          type="text"
          inputMode="url"
          enterKeyHint="go"
          autoComplete="off"
          autoCapitalize="off"
          hasSpellCheck={false}
          placeholder={onNavigate ? 'Search or type an address' : 'No page open yet'}
          isReadOnly={onNavigate === undefined}
          startIcon={address?.isSecure ? LockClosedIcon : GlobeAltIcon}
          value={draft ?? shown(address)}
          onChange={(next) => setDraft(next)}
          onEnter={go}
          onKeyDown={(e) => { if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur() } }}
          controlXstyle={styles.control}
        />
      </HStack>
      {address?.href && (
        <IconButton label="Open this page in a new tab" tooltip="Open in a new tab" variant="ghost" size="sm" href={address.href} target="_blank" rel="noreferrer" icon={<Icon icon={ArrowTopRightOnSquareIcon} size="sm" />} />
      )}
      {running ? <Spinner size="sm" aria-label="The browser is working" /> : <StatusDot variant={isLive ? 'success' : 'neutral'} label={statusText} isPulsing={isLive && !hasControl} />}
      {hasControl ? (
        <Button label="Hand back" size="sm" variant="primary" isDisabled={controlStatus === 'taking'} onClick={onHandBack} />
      ) : isLive ? (
        <Button label={controlStatus === 'held' ? 'Take control here' : 'Take control'} size="sm" onClick={onTake} />
      ) : null}
      {onCollapse ? (
        <IconButton label="Close expanded view" tooltip="Close expanded view" variant="ghost" size="sm" icon={<Icon icon={ArrowsPointingInIcon} size="sm" />} onClick={onCollapse} />
      ) : onExpand ? (
        <IconButton label="Expand" tooltip="Expand the browser view" variant="ghost" size="sm" icon={<Icon icon={ArrowsPointingOutIcon} size="sm" />} onClick={onExpand} />
      ) : null}
    </HStack>
  )
}
