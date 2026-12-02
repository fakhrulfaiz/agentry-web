'use client'

/**
 * The agent form's Apps section: connected apps plus saved grants, or a
 * per-app choice of all tools, chosen tools, or off; plus whether writes on
 * the user's behalf ask first. Agentry enforces these on every app call.
 */
import { Link } from '@astryxdesign/core/Link'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import type { AgentAppGrants } from '@/api/types'
import { appName } from '@/connectors/catalog'
import { AppLogo } from '@/ui/shared/AppLogo'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

type Mode = 'all' | 'choose' | 'off'
const MODES: { mode: Mode; label: string }[] = [{ mode: 'all', label: 'All tools' }, { mode: 'choose', label: 'Choose tools' }, { mode: 'off', label: 'Off' }]

/** Tool slugs typed as a comma list. */
export const parseSlugs = (text: string): string[] => [...new Set(text.split(/[\s,]+/u).map((s) => s.trim().toUpperCase()).filter(Boolean))]

export function AppsSection({ connected, value, onChange, sendPolicy, onSendPolicy }: {
  /** Connected app slugs; `null` when the status is unknown. */
  connected: string[] | null
  value: AgentAppGrants | null
  onChange(next: AgentAppGrants | null): void
  sendPolicy: 'ask' | 'auto'
  onSendPolicy(next: 'ask' | 'auto'): void
}) {
  // Let an agent be configured for the two common app integrations before
  // they are connected. The agent can then ask the owner to connect them.
  const apps = [...new Set([...(connected ?? []), ...Object.keys(value ?? {}), 'gmail', 'googlecalendar'])]
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(value ?? {}).flatMap(([slug, grant]) => (Array.isArray(grant) ? [[slug, grant.join(', ')]] : []))),
  )
  const modeOf = (slug: string): Mode => {
    const grant = value?.[slug]
    return grant === undefined ? 'off' : grant === 'all' ? 'all' : 'choose'
  }
  const setMode = (slug: string, mode: Mode) => {
    const next = { ...value }
    if (mode === 'off') delete next[slug]
    else next[slug] = mode === 'all' ? 'all' : parseSlugs(drafts[slug] ?? '')
    onChange(next)
  }
  const setTools = (slug: string, text: string) => {
    setDrafts((d) => ({ ...d, [slug]: text }))
    onChange({ ...value, [slug]: parseSlugs(text) })
  }

  return (
    <VStack gap={4}>
      {apps.length === 0 ? (
        <Text type="supporting" color="secondary">Connect apps on the <Link href="/plugins?tab=connectors">Plugins page</Link> to choose which this agent may use.</Text>
      ) : (
        <>
        <Text type="supporting" color="secondary">
          Choose the apps this agent may use. Gmail and Google Calendar can be enabled here before connecting an account; the agent will ask you to connect one when it needs it. You can also connect accounts on the <Link href="/plugins?tab=connectors">Plugins page</Link>.
        </Text>
        <SettingList label={`Apps (${String(apps.length)})`}>
          <SettingRow>
            <Switch
              label="Limit this agent to specific apps"
              description="Off: the agent may use every app you connect."
              value={value !== null}
              onChange={(limit) => onChange(limit ? Object.fromEntries(apps.map((slug) => [slug, 'all' as const])) : null)}
            />
          </SettingRow>
          {apps.map((slug) => (
            <SettingRow
              key={slug}
              media={<AppLogo slug={slug} name={appName(slug)} size={20} />}
              title={appName(slug)}
              description={connected === null ? 'Connection status unavailable' : connected.includes(slug) ? 'Connected to your account' : 'Allowed here, but no account is connected yet'}
              control={value === null ? (
                <Text type="supporting" color="secondary">All tools</Text>
              ) : (
                <SegmentedControl label={`${slug} access`} size="sm" value={modeOf(slug)} onChange={(mode) => setMode(slug, mode as Mode)}>
                  {MODES.map(({ mode, label }) => <SegmentedControlItem key={mode} value={mode} label={label} />)}
                </SegmentedControl>
              )}
            >
              {value !== null && modeOf(slug) === 'choose' && (
                <TextInput label={`${slug} tools`} description="Tool names, comma separated, such as GMAIL_FETCH_EMAILS." value={drafts[slug] ?? ''} onChange={(text) => setTools(slug, text)} />
              )}
            </SettingRow>
          ))}
        </SettingList>
        </>
      )}
      <SettingList>
        <SettingRow
          title="Sending on your behalf"
          description="Emails, messages, posts and other changes an app makes for you."
          control={
            <SegmentedControl label="Sending on your behalf" size="sm" value={sendPolicy} onChange={(next) => onSendPolicy(next as 'ask' | 'auto')}>
              <SegmentedControlItem value="ask" label="Ask every time" />
              <SegmentedControlItem value="auto" label="Send without asking" />
            </SegmentedControl>
          }
        />
      </SettingList>
    </VStack>
  )
}
