'use client'

/** Agentry's tools: it has others in Bot mode than behind the Ask Agentry button, so each place has its own list, size and switches. */
import { Banner } from '@astryxdesign/core/Banner'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from '@/api/client'
import type { AgentToolsReport, ToolGroupInfo, ToolGroupModes } from '@/api/types'
import { CapabilitiesPanel } from '@/ui/agents/CapabilitiesPanel'

type Place = 'bot' | 'app'

/** A group in a few words; what differs between the places is in `ONLY`. */
const SHORT: Record<string, string> = {
  documents: 'Documents, sheets, slides and small apps.',
  bots: 'Your bots and work handed to them.',
  routines: 'Scheduled tasks.',
  learning: 'Notes, learned skills and past chats.',
  manage: 'Creates and changes agents, projects and skills.',
  apps: 'Gmail, Calendar and other connected apps.',
}
const ONLY: Record<Place, Record<string, string>> = {
  bot: { core: 'Files, shell, web and questions.', manage: 'Looks up agents, projects and sandboxes.', bot_departments: 'The folders of your bots.' },
  app: { core: 'Reads files, web and questions.', bot_departments: 'The settings of your bots.', sandboxes: 'Lists, creates and starts sandboxes.' },
}

/** The groups with only the tools this place has, the biggest first; a group without any is left out. */
export function groupsOfPlace(groups: readonly ToolGroupInfo[], report: AgentToolsReport, place: Place): ToolGroupInfo[] {
  return groups.flatMap((group) => {
    const here = new Map(report.tools.filter((tool) => tool.group === group.name).map((tool) => [tool.name, tool.tokens]))
    if (here.size === 0) return []
    return [{
      ...group,
      description: ONLY[place][group.name] ?? SHORT[group.name] ?? group.description,
      tools: group.tools.filter((tool) => here.has(tool.name)),
      tokens: [...here.values()].reduce((sum, tokens) => sum + tokens, 0),
    }]
  }).sort((a, b) => b.tokens - a.tokens)
}

export function PlaceTools({ id, groups, bot, app, onChange, children }: {
  id: string
  groups: ToolGroupInfo[]
  bot: ToolGroupModes
  /** `null`: the same as in Bot mode, until one of the two is changed. */
  app: ToolGroupModes | null
  onChange(next: { bot: ToolGroupModes; app: ToolGroupModes }): void
  /** What only Bot mode has, as only there it has a computer. */
  children?: ReactNode
}) {
  const [place, setPlace] = useState<Place>('bot')
  const [reports, setReports] = useState<Record<Place, AgentToolsReport> | 'failed' | null>(null)
  useEffect(() => {
    if (groups.length === 0) return
    let alive = true
    const all = groups.filter((group) => group.fromSandbox !== true).map((group) => group.name)
    Promise.all([api.getAgentTools(id, { loaded: all }), api.getAgentTools(id, { loaded: all, place: 'app' })])
      .then(([inBots, inApp]) => { if (alive) setReports({ bot: inBots, app: inApp }) }, () => { if (alive) setReports('failed') })
    return () => { alive = false }
  }, [id, groups])
  const here = useMemo(() => (reports === null || reports === 'failed' ? [] : groupsOfPlace(groups, reports[place], place)), [groups, reports, place])
  if (groups.length === 0) return children
  return (
    <VStack gap={4}>
      <TabList value={place} onChange={(value) => setPlace(value as Place)} role="tablist" hasDivider aria-label="Where Agentry works">
        <Tab value="bot" label="Bot mode" />
        <Tab value="app" label="Ask Agentry" />
      </TabList>
      {reports === null && <Text type="supporting" color="secondary">Loading tools…</Text>}
      {reports === 'failed' && <Banner status="error" title="Could not load Agentry's tools." />}
      {here.length > 0 && <CapabilitiesPanel
        key={place}
        groups={here}
        presets={[]}
        kind="builtin"
        preset={null}
        toolGroups={place === 'bot' ? bot : (app ?? bot)}
        onChange={({ toolGroups }) => onChange(place === 'bot' ? { bot: toolGroups, app: app ?? bot } : { bot, app: toolGroups })}
        onPresetSaved={async () => []}
      />}
      {place === 'bot' && children}
    </VStack>
  )
}
