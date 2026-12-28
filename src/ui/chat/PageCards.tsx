'use client'

/**
 * Web pages an agent made, as pictures in the chat: the page itself, small and still. Press one to open it beside the
 * chat; Full screen shows it over everything. Used for delivered HTML files and for those an answer wrote.
 */
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import { ArrowDownTrayIcon, ArrowsPointingOutIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useState } from 'react'
import { usePreviewPanel } from '@/preview/store'
import { fileUrl } from '@/preview/use-file-bytes'
import { HtmlPage } from '@/ui/preview/HtmlPage'
import { FullscreenFrame } from '@/ui/shared/FullscreenFrame'
import { ScaledPicture } from '@/ui/shared/AppThumb'

const styles = stylex.create({
  card: { inlineSize: '100%', maxInlineSize: 560, borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], borderRadius: radiusVars['--radius-container'], overflow: 'hidden' },
  picture: { position: 'relative', borderBlockEndWidth: 1, borderBlockEndStyle: 'solid', borderBlockEndColor: colorVars['--color-border'] },
  open: {
    all: 'unset', position: 'absolute', inset: 0, cursor: 'pointer',
    outlineStyle: { default: 'none', ':focus-visible': 'solid' }, outlineWidth: 2, outlineOffset: -3, outlineColor: colorVars['--color-accent'],
  },
  foot: { paddingBlock: 6, paddingInlineStart: 12, paddingInlineEnd: 6 },
  name: { flexGrow: 1, minInlineSize: 0 },
  full: { blockSize: '100%' },
})

function PageCard({ sessionId, path, onOpen }: { sessionId: string; path: string; onOpen?: (() => void) | undefined }) {
  const { actions } = usePreviewPanel()
  const [at, setAt] = useState(path)
  const [isGone, setIsGone] = useState(false)
  const onMissing = useCallback(() => setIsGone(true), [])
  const name = path.split('/').at(-1)!
  const download = <IconButton label="Download" tooltip="Download" size="sm" variant="ghost" href={fileUrl(sessionId, path, true)} icon={<Icon icon={ArrowDownTrayIcon} size="sm" />} />
  if (isGone) return null
  return (
    <div {...stylex.props(styles.card)} data-testid="page-card">
      <FullscreenFrame stretch keepsBar title={name} bar={download} footer={(enter) => (
        <HStack gap={1} vAlign="center" xstyle={styles.foot}>
          <VStack xstyle={styles.name}><Text weight="medium" maxLines={1}>{name}</Text></VStack>
          {download}
          <IconButton label="Full screen" tooltip="Full screen" size="sm" variant="ghost" icon={<Icon icon={ArrowsPointingOutIcon} size="sm" />} onClick={() => { setAt(path); enter() }} />
        </HStack>
      )}>
        {(full) => full
          ? <div {...stylex.props(styles.full)}><HtmlPage sessionId={sessionId} path={at} onLink={setAt} /></div>
          : (
            <div {...stylex.props(styles.picture)}>
              <ScaledPicture><HtmlPage sessionId={sessionId} path={path} onMissing={onMissing} /></ScaledPicture>
              <button type="button" aria-label={`Open ${name}`} onClick={onOpen ?? (() => actions.openFile(path))} {...stylex.props(styles.open)} />
            </div>
          )}
      </FullscreenFrame>
    </div>
  )
}

/** Many changed pages are work on a project's own code, not something to look at. */
const MOST = 3

/** A site is shown by its first page; its links lead to the others. */
export function firstPages(paths: readonly string[]): string[] {
  const homes = paths.flatMap((path) => (/(?:^|\/)index\.html?$/iu.test(path) ? [path.slice(0, path.lastIndexOf('/') + 1)] : []))
  return paths.filter((path) => !homes.some((home) => path.startsWith(home) && !/^index\.html?$/iu.test(path.slice(home.length))))
}

export function PageCards({ sessionId, paths: all, onOpen }: { sessionId: string; paths: readonly string[]; onOpen?: ((path: string) => void) | undefined }) {
  const paths = firstPages(all)
  if (paths.length === 0 || paths.length > MOST) return null
  return <VStack gap={2}>{paths.map((path) => <PageCard key={path} sessionId={sessionId} path={path} onOpen={onOpen === undefined ? undefined : () => onOpen(path)} />)}</VStack>
}
