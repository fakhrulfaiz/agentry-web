'use client'

import { SideNavItem } from '@astryxdesign/core/SideNav'
import { ChatBubbleLeftIcon, FolderIcon, InboxIcon, RectangleStackIcon } from '@heroicons/react/24/outline'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { OAIProject } from '@/api/types'
import { ARTIFACTS_NO_SELECTION, ARTIFACT_FILTERS, NO_PROJECT, type ArtifactsFeed, type ArtifactsSelection } from '@/artifacts/panel'
import type { ShellIdentity } from '../UserMenu'
import { usePanelState } from './panel-feed'
import { Count, PanelSection, SectionPanel } from './SectionPanel'

/** Artifacts: what kind, and which project or chat it came from, over what the page loaded. */
export function ArtifactsPanel({ identity }: { identity: ShellIdentity }) {
  const [feed] = usePanelState<ArtifactsFeed | null>('artifacts.feed', null)
  const [selection, setSelection] = usePanelState<ArtifactsSelection>('artifacts.selection', ARTIFACTS_NO_SELECTION)
  const [projects, setProjects] = useState<OAIProject[]>([])
  useEffect(() => {
    let alive = true
    void api.listProjects({ status: 'active' }).then((page) => { if (alive) setProjects(page.data) }, () => undefined)
    return () => { alive = false }
  }, [])
  const nameOf = (id: string) => projects.find((project) => project.id === id)?.name ?? 'Project'
  const pick = (patch: Partial<ArtifactsSelection>) => setSelection((current) => ({ ...current, ...patch }))
  const named = (feed?.projects ?? []).filter((project) => project.id !== null)
  const loose = feed?.projects.find((project) => project.id === null)

  return (
    <SectionPanel title="Artifacts" identity={identity}>
      <PanelSection title="Library" index={0}>
        <SideNavItem label="Everything" size="sm" icon={RectangleStackIcon} isSelected={selection.project === null && selection.chat === null && selection.kind === 'all'} endContent={<Count value={feed?.total ?? 0} />} onClick={() => setSelection(ARTIFACTS_NO_SELECTION)} />
        {ARTIFACT_FILTERS.filter((kind) => kind.id !== 'all').map((kind) => (
          <SideNavItem key={kind.id} label={kind.label} size="sm" isSelected={selection.kind === kind.id} isDisabled={(feed?.kinds[kind.id] ?? 0) === 0 && selection.kind !== kind.id} endContent={<Count value={feed?.kinds[kind.id] ?? 0} />} onClick={() => pick({ kind: kind.id })} />
        ))}
      </PanelSection>
      {(named.length > 0 || loose !== undefined) && (
        <PanelSection title="Projects" index={1}>
          {named.map((project) => (
            <SideNavItem key={project.id} label={nameOf(project.id!)} size="sm" icon={FolderIcon} collapsible={{ defaultIsCollapsed: selection.project !== project.id }} isSelected={selection.project === project.id && selection.chat === null} endContent={<Count value={project.count} />} onClick={() => pick({ project: project.id, chat: null })}>
              {project.chats.map((chat) => (
                <SideNavItem key={chat.id} label={chat.title} size="sm" icon={ChatBubbleLeftIcon} isSelected={selection.chat === chat.id} endContent={<Count value={chat.count} />} onClick={() => pick({ project: project.id, chat: chat.id })} />
              ))}
            </SideNavItem>
          ))}
          {loose !== undefined && (
            <SideNavItem label="Not in a project" size="sm" icon={InboxIcon} collapsible={{ defaultIsCollapsed: selection.project !== NO_PROJECT }} isSelected={selection.project === NO_PROJECT && selection.chat === null} endContent={<Count value={loose.count} />} onClick={() => pick({ project: NO_PROJECT, chat: null })}>
              {loose.chats.map((chat) => (
                <SideNavItem key={chat.id} label={chat.title} size="sm" icon={ChatBubbleLeftIcon} isSelected={selection.chat === chat.id} endContent={<Count value={chat.count} />} onClick={() => pick({ project: NO_PROJECT, chat: chat.id })} />
              ))}
            </SideNavItem>
          )}
        </PanelSection>
      )}
    </SectionPanel>
  )
}
