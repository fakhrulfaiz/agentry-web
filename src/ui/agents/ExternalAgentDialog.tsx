'use client'

/** An external agent opened from the Agents page: what it is, its graph or crew, and the details of the part you choose. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Dialog } from '@astryxdesign/core/Dialog'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import { ArrowTopRightOnSquareIcon, ExclamationTriangleIcon, PlusIcon, RectangleGroupIcon, XMarkIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, isSignedOut } from '@/api/client'
import { editPage, frameworkName, insideOf, type AgentInside } from '@/agents/external'
import { crewPicture, graphPicture } from '@/agents/picture'
import { goToLogin } from '@/chat/use-conversation'
import type { Harness } from '@/coding/tools'
import { AgentPicture } from './AgentPicture'
import { AgentFacts, NodeDetails } from './ExternalAgentDetails'
import { ExternalAgentTile } from './ExternalAgentTile'

const WIDE = '@media (min-width: 900px)'
const LINE = colorVars['--color-border']

const styles = stylex.create({
  shell: { display: 'flex', flexDirection: 'column', blockSize: 'min(860px, 94dvh)' },
  header: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 12, paddingBlock: 16, paddingInlineStart: 24, paddingInlineEnd: 16, borderBlockEndWidth: 1, borderBlockEndStyle: 'solid', borderBlockEndColor: LINE },
  // The close button stays in the corner when the actions move to their own line.
  titles: { flexGrow: 1, flexBasis: 200, minInlineSize: 0, display: 'flex', flexDirection: 'column', gap: 2 },
  close: { order: { default: 0, [WIDE]: 3 } },
  actions: { display: 'flex', gap: 8, flexBasis: { default: '100%', [WIDE]: 'auto' } },
  body: { flexGrow: 1, minBlockSize: 0, display: 'flex', flexDirection: { default: 'column', [WIDE]: 'row' }, overflowY: { default: 'auto', [WIDE]: 'hidden' } },
  picture: { display: 'flex', flexDirection: 'column', minInlineSize: 0, flexGrow: { default: 0, [WIDE]: 1 }, flexShrink: 0, flexBasis: { default: 'min(56%, 440px)', [WIDE]: 0 }, minBlockSize: 0 },
  aside: { boxSizing: 'border-box', padding: 24, inlineSize: { default: '100%', [WIDE]: 380 }, flexShrink: 0, overflowY: { default: 'visible', [WIDE]: 'auto' }, borderStyle: 'solid', borderColor: LINE, borderWidth: 0, borderInlineStartWidth: { default: 0, [WIDE]: 1 }, borderBlockStartWidth: { default: 1, [WIDE]: 0 } },
  message: { padding: 24, flexGrow: 1 },
  center: { display: 'grid', placeItems: 'center', flexGrow: 1, padding: 24 },
  waiting: { padding: 32, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 28, flexGrow: 1 },
})

export function ExternalAgentDialog({ id, entry, onClose, onLookedAgain, isOverEditor = false }: {
  /** Its `runs_on` value; null is closed. */
  id: string | null
  /** Its row of the list; undefined until the list is read, or when it is gone. */
  entry: Harness | undefined
  onClose(): void
  /** Try again worked: what the list says about the agent may be old. */
  onLookedAgain(): void
  /** Opened from an agent being edited: no New chat, which would leave the page and the changes. */
  isOverEditor?: boolean
}) {
  return (
    <Dialog isOpen={id !== null} onOpenChange={(open) => !open && onClose()} width="min(1180px, 96vw)" maxHeight="94dvh" padding={0} purpose="info" aria-label={entry?.name ?? 'External agent'}>
      {id !== null && <Opened key={id} id={id} entry={entry} onClose={onClose} onLookedAgain={onLookedAgain} isOverEditor={isOverEditor} />}
    </Dialog>
  )
}

const isNarrow = (): boolean => window.matchMedia?.('(max-width: 899.98px)').matches === true

function Opened({ id, entry, onClose, onLookedAgain, isOverEditor }: { id: string; entry: Harness | undefined; onClose(): void; onLookedAgain(): void; isOverEditor: boolean }) {
  const [inside, setInside] = useState<AgentInside | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const aside = useRef<HTMLDivElement>(null)
  const alive = useRef(true)
  const look = useCallback(async (refresh: boolean) => {
    setInside(null)
    setError(null)
    setSelected(null)
    try {
      const found = await insideOf(id, refresh)
      if (!alive.current) return
      setInside(found)
      if (refresh) onLookedAgain()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      if (alive.current) setError(err instanceof ApiError && err.message !== '' ? err.message : 'Could not open this agent.')
    }
  }, [id, onLookedAgain])
  useEffect(() => {
    alive.current = true
    void look(false)
    return () => { alive.current = false }
  }, [look])

  const picture = useMemo(() => {
    if (inside?.graph !== undefined && inside.graph.nodes.length > 0) return graphPicture(inside.graph)
    if (inside?.crew !== undefined && inside.crew.members.length + inside.crew.tasks.length > 0) return crewPicture(inside.crew)
    return null
  }, [inside])
  const item = picture?.nodes.find((node) => node.path === selected)
  const select = (path: string | null) => {
    setSelected(path)
    if (aside.current !== null) aside.current.scrollTop = 0
    // On a phone the details are under the picture.
    if (path !== null && isNarrow()) aside.current?.scrollIntoView({ block: 'nearest' })
  }
  /** From the details: the button pressed there goes away, so the node in the picture takes the focus. */
  const selectFromDetails = (path: string | null) => {
    const node = [...body.current?.querySelectorAll<HTMLElement>('[data-path]') ?? []].find((one) => one.dataset.path === (path ?? selected))
    node?.focus({ preventScroll: isNarrow() })
    select(path)
  }

  const name = entry?.name ?? id.slice(id.indexOf('/') + 1)
  const isReady = entry?.available === true && inside?.ok !== false
  const problem = inside?.ok === false ? 'Does not load' : error === null && entry?.available === false ? entry.reason ?? 'Not available' : undefined
  const edit = inside === null ? undefined : editPage(inside.page, window.location.hostname)
  const again = <Button label="Try again" size="sm" onClick={() => void look(true)} />

  return (
    <div {...stylex.props(styles.shell)}>
      <div {...stylex.props(styles.header)}>
        <ExternalAgentTile name={name} framework={entry?.framework} />
        <div {...stylex.props(styles.titles)}>
          <Heading level={2} maxLines={1}>{name}</Heading>
          {entry?.description !== undefined && <Text type="supporting" color="secondary" maxLines={2}>{entry.description}</Text>}
          <HStack gap={1} vAlign="center">
            {problem !== undefined && <Icon icon={ExclamationTriangleIcon} size="sm" color="warning" />}
            <Text type="supporting" color="secondary">{[...(entry?.framework === undefined ? [] : [frameworkName(entry.framework)]), ...(problem !== undefined ? [problem] : isReady && inside !== null ? ['Ready'] : [])].join(' · ')}</Text>
          </HStack>
        </div>
        <div {...stylex.props(styles.close)}><IconButton label="Close" icon={<Icon icon={XMarkIcon} />} variant="ghost" size="sm" onClick={onClose} /></div>
        <div {...stylex.props(styles.actions)}>
          {edit !== undefined && <Button label="Edit in Agent dock" variant="ghost" icon={<Icon icon={ArrowTopRightOnSquareIcon} size="sm" />} href={edit} target="_blank" rel="noopener noreferrer" />}
          {!isOverEditor && <Button label="New chat" icon={<Icon icon={PlusIcon} size="sm" />} variant="primary" isDisabled={!isReady} href={`/?runs_on=${encodeURIComponent(id)}`} />}
        </div>
      </div>
      {error !== null ? (
        <div {...stylex.props(styles.message)}><Banner status="error" title={error} endContent={again} /></div>
      ) : inside === null ? (
        <div role="status" aria-busy="true" aria-label="Loading agent" {...stylex.props(styles.waiting)}>
          <Skeleton width={84} height={28} />
          <Skeleton width={220} height={46} index={1} />
          <Skeleton width={220} height={46} index={2} />
          <Skeleton width={84} height={28} index={3} />
        </div>
      ) : (
        <div ref={body} {...stylex.props(styles.body)}>
          <div {...stylex.props(styles.picture)}>
            {!inside.ok && <div {...stylex.props(styles.message)}><Banner status="error" title={inside.problem ?? 'This agent does not load.'} description={inside.where === undefined ? undefined : `${inside.where.file}${inside.where.line === null ? '' : `, line ${String(inside.where.line)}`}`} endContent={again} /></div>}
            {picture !== null ? <AgentPicture picture={picture} label={inside.crew === undefined ? 'Graph' : 'Crew'} selected={selected} onSelect={select} />
              : inside.ok && <div {...stylex.props(styles.center)}><EmptyState icon={<Icon icon={RectangleGroupIcon} size="lg" color="secondary" />} title="This agent has no picture." /></div>}
          </div>
          <div ref={aside} role="region" aria-label={item === undefined ? 'About' : item.title} {...stylex.props(styles.aside)}>
            {item === undefined || picture === null ? <AgentFacts entry={entry} inside={inside} /> : <NodeDetails key={item.path} item={item} picture={picture} onSelect={selectFromDetails} />}
          </div>
        </div>
      )}
    </div>
  )
}
