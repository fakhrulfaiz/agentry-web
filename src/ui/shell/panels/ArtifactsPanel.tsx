'use client'

import { ChatBubbleLeftIcon, FolderIcon, InboxIcon, RectangleStackIcon } from '@heroicons/react/24/outline'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { OAIProject } from '@/api/types'
import { ARTIFACTS_NO_SELECTION, ARTIFACT_FILTERS, NO_PROJECT, type ArtifactsFeed, type ArtifactsSelection } from '@/artifacts/panel'
import { useInBotMode } from '../section-href'
import type { ShellIdentity } from '../UserMenu'
import { usePanelState } from './panel-feed'
import { PanelRow } from './PanelList'
import { PanelSection, SectionPanel } from './SectionPanel'

/** Artifacts (Files in Bot mode, where a bot's chats are in no project): what kind, and which project or chat it came from, over what the page loaded. */
export function ArtifactsPanel({ identity }: { identity: ShellIdentity }) {
  const inBots = useInBotMode()
  const [feed] = usePanelState<ArtifactsFeed | null>(inBots ? 'artifacts.bots.feed' : 'artifacts.feed', null)
  const [selection, setSelection] = usePanelState<ArtifactsSelection>(inBots ? 'artifacts.bots.selection' : 'artifacts.selection', ARTIFACTS_NO_SELECTION)
  const [projects, setProjects] = useState<OAIProject[]>([])
  useEffect(() => {
    if (inBots) return undefined
    let alive = true
    void api.listProjects({ status: 'active' }).then((page) => { if (alive) setProjects(page.data) }, () => undefined)
    return () => { alive = false }
  }, [inBots])
  const nameOf = (id: string) => projects.find((project) => project.id === id)?.name ?? 'Project'
  const pick = (patch: Partial<ArtifactsSelection>) => setSelection((current) => ({ ...current, ...patch }))
  const named = (feed?.projects ?? []).filter((project) => project.id !== null)
  const loose = feed?.projects.find((project) => project.id === null)

  return (
    <SectionPanel title={inBots ? 'Files' : 'Artifacts'} identity={identity}>
      <PanelSection title="Library" index={0}>
        <PanelRow label="Everything" icon={RectangleStackIcon} isSelected={selection.project === null && selection.chat === null && selection.kind === 'all'} end={feed?.total ?? 0} onClick={() => setSelection(ARTIFACTS_NO_SELECTION)} />
        {ARTIFACT_FILTERS.filter((kind) => kind.id !== 'all').map((kind) => (
          <PanelRow key={kind.id} label={kind.label} isSelected={selection.kind === kind.id} isDisabled={(feed?.kinds[kind.id] ?? 0) === 0 && selection.kind !== kind.id} end={feed?.kinds[kind.id] ?? 0} onClick={() => pick({ kind: kind.id })} />
        ))}
      </PanelSection>
      {inBots && loose !== undefined && (
        <PanelSection title="Chats" index={1}>
          {loose.chats.map((chat) => (
            <PanelRow key={chat.id} label={chat.title} icon={ChatBubbleLeftIcon} isSelected={selection.chat === chat.id} end={chat.count} onClick={() => pick({ project: NO_PROJECT, chat: selection.chat === chat.id ? null : chat.id })} />
          ))}
        </PanelSection>
      )}
      {!inBots && (named.length > 0 || loose !== undefined) && (
        <PanelSection title="Projects" index={1}>
          {named.map((project) => (
            <PanelRow key={project.id} label={nameOf(project.id!)} icon={FolderIcon} defaultIsOpen={selection.project === project.id} isSelected={selection.project === project.id && selection.chat === null} end={project.count} onClick={() => pick({ project: project.id, chat: null })}>
              {project.chats.map((chat) => (
                <PanelRow key={chat.id} label={chat.title} icon={ChatBubbleLeftIcon} isSelected={selection.chat === chat.id} end={chat.count} onClick={() => pick({ project: project.id, chat: chat.id })} />
              ))}
            </PanelRow>
          ))}
          {loose !== undefined && (
            <PanelRow label="Not in a project" icon={InboxIcon} defaultIsOpen={selection.project === NO_PROJECT} isSelected={selection.project === NO_PROJECT && selection.chat === null} end={loose.count} onClick={() => pick({ project: NO_PROJECT, chat: null })}>
              {loose.chats.map((chat) => (
                <PanelRow key={chat.id} label={chat.title} icon={ChatBubbleLeftIcon} isSelected={selection.chat === chat.id} end={chat.count} onClick={() => pick({ project: NO_PROJECT, chat: chat.id })} />
              ))}
            </PanelRow>
          )}
        </PanelSection>
      )}
    </SectionPanel>
  )
}
