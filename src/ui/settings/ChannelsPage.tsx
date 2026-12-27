'use client'

/**
 * Settings → Channels: every platform on the left (set up ones first), the chosen one on the right with its state,
 * paired accounts and credentials. Narrow screens show one of the two at a time.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { List, ListItem } from '@astryxdesign/core/List'
import { Spinner } from '@astryxdesign/core/Spinner'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { ChannelAdapterStatus, ChannelBinding, ChannelConfigList, OAIAgent } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { useCachedState } from '@/ui/page-cache'
import { ChannelAccounts } from './channels/ChannelAccounts'
import { ChannelLogo } from './channels/ChannelLogo'
import { ChannelSetup } from './channels/ChannelSetup'
import { channelStatus } from './channels/channel-view'

const WIDE = '@media (min-width: 720px)'

const styles = stylex.create({
  split: {
    display: 'grid',
    gridTemplateColumns: { default: 'minmax(0, 1fr)', [WIDE]: '232px minmax(0, 1fr)' },
    gridTemplateRows: 'minmax(0, 1fr)',
    blockSize: '100%',
  },
  column: { minBlockSize: 0, overflowY: 'auto' },
  list: {
    borderStyle: 'solid',
    borderColor: 'var(--color-border)',
    borderWidth: 0,
    borderInlineEndWidth: { default: 0, [WIDE]: 1 },
  },
  hiddenWhenNarrow: { display: { default: 'none', [WIDE]: 'flex' } },
  narrowOnly: { display: { default: 'flex', [WIDE]: 'none' } },
})

export function ChannelsPage({ isAdmin }: { isAdmin: boolean }) {
  const [adapters, setAdapters] = useCachedState<ChannelAdapterStatus[]>('settings.channels.adapters')
  const [bindings, setBindings] = useState<ChannelBinding[]>([])
  const [agents, setAgents] = useState<OAIAgent[]>([])
  const [config, setConfig] = useCachedState<ChannelConfigList>('settings.channels.config')
  const [chosen, setChosen] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [catalog, channels, settings, agentList] = await Promise.all([api.channelCatalog(), api.listChannels(), api.channelConfig(), api.listAgents()])
      setAdapters(catalog.data)
      setBindings(channels.data)
      setConfig(settings)
      setAgents(agentList.data)
      setError(null)
    } catch (cause) {
      if (isSignedOut(cause)) return goToLogin()
      setError(cause instanceof ApiError ? cause.message : 'Could not load channel settings.')
    }
  }, [])

  useEffect(() => { void load() }, [load])

  // A start in progress or a failed one (the API retries it) changes without anything done here.
  const isUnsettled = adapters?.some((adapter) => adapter.state === 'starting' || adapter.state === 'failed') ?? false
  useEffect(() => {
    if (!isUnsettled) return
    const timer = setInterval(() => { if (!document.hidden) void load() }, 10_000)
    return () => clearInterval(timer)
  }, [isUnsettled, load])

  if (adapters === null) {
    return (
      <VStack gap={3} padding={4}>
        <Heading level={1}>Channels</Heading>
        {error === null ? <Spinner label="Loading channels" /> : <Banner status="error" title={error} endContent={<Button label="Try again" size="sm" variant="secondary" onClick={() => void load()} />} />}
      </VStack>
    )
  }

  const matches = adapters.filter((adapter) => adapter.name.toLowerCase().includes(query.trim().toLowerCase()))
  const groups = [
    { title: 'Set up', items: matches.filter((adapter) => adapter.enabled) },
    { title: 'Available', items: matches.filter((adapter) => !adapter.enabled) },
  ].filter((group) => group.items.length > 0)
  const selected = adapters.find((adapter) => adapter.id === chosen)
    ?? adapters.find((adapter) => adapter.enabled)
    ?? adapters.find((adapter) => adapter.id === 'telegram')
    ?? adapters[0]
  const status = selected && channelStatus(selected)

  return (
    <div {...stylex.props(styles.split)}>
      <VStack gap={3} padding={3} xstyle={[styles.column, styles.list, chosen !== null && styles.hiddenWhenNarrow]}>
        <Heading level={1}>Channels</Heading>
        <TextInput type="search" label="Search platforms" isLabelHidden placeholder="Search" startIcon="search" value={query} onChange={setQuery} />
        {groups.map((group) => (
          <List key={group.title} density="compact" header={<Text type="supporting" color="secondary">{group.title}</Text>}>
            {group.items.map((adapter) => (
              <ListItem
                key={adapter.id}
                label={adapter.name}
                startContent={<ChannelLogo id={adapter.id} name={adapter.name} size={20} />}
                endContent={adapter.enabled ? <StatusDot variant={channelStatus(adapter).dot} label={channelStatus(adapter).label} /> : undefined}
                isSelected={adapter.id === selected?.id}
                onClick={() => setChosen(adapter.id)}
              />
            ))}
          </List>
        ))}
        {groups.length === 0 && <Text type="supporting" color="secondary">No platform matches.</Text>}
      </VStack>

      {selected && status && (
        <VStack key={selected.id} gap={5} padding={5} xstyle={[styles.column, chosen === null && styles.hiddenWhenNarrow]}>
          <HStack xstyle={styles.narrowOnly}>
            <Button label="All platforms" size="sm" variant="ghost" onClick={() => setChosen(null)} />
          </HStack>
          <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
            <HStack gap={3} vAlign="center">
              <ChannelLogo id={selected.id} name={selected.name} size={32} />
              <Heading level={2}>{selected.name}</Heading>
              <Token label={status.label} size="sm" color={status.token} />
            </HStack>
            <Button label="Setup guide" size="sm" variant="secondary" href={selected.setup_url} target="_blank" rel="noreferrer" />
          </HStack>
          {error !== null && <Banner status="error" title={error} />}
          {selected.state === 'failed' && <Banner status="error" title={selected.error ?? 'Channels could not start.'} />}
          {selected.enabled && (
            <ChannelAccounts adapter={selected} bindings={bindings.filter((binding) => binding.provider === selected.id)} agents={agents} onChanged={load} />
          )}
          {!isAdmin ? (
            <Text type="supporting" color="secondary">Ask an Agentry admin to configure platform credentials.</Text>
          ) : config?.secrets_enabled ? (
            <ChannelSetup adapter={selected} saved={config.data.find((item) => item.provider === selected.id)} onChanged={load} />
          ) : (
            <Banner status="warning" title="Set AGENTRY_SECRETS_KEY on the API to save credentials here." />
          )}
        </VStack>
      )}
    </div>
  )
}
