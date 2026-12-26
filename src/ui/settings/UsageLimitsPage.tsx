'use client'

/**
 * Settings → Usage: what was spent (`UsageOverview`), then the limits that stop new turns (daily and monthly, a
 * warning level, a daily limit per bot and per agent, each with how much of it is used) and the price of each model
 * (USD per million tokens; your price replaces the catalog's). An empty limit field means no limit. A limit applies
 * from the next turn; a running turn always finishes.
 */
import { useModelName } from '@/coding/use-harnesses'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { Selector } from '@astryxdesign/core/Selector'
import { pixel, Table, type TableColumn } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { XMarkIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { UsageLimits, UsagePrice } from '@/api/types'
import { useFeature } from '@/ui/shell/features'
import { goToLogin } from '@/chat/use-conversation'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { UsageOverview } from '@/ui/usage/UsageOverview'
import { limitReset, preciseMoney, utcRangeDates } from '@/usage/format'

interface Named { id: string; name: string }

/** "" or junk is no limit; otherwise the number, never negative. */
export function parseAmount(text: string): number | null {
  const value = Number.parseFloat(text.trim().replace(/^\$/, ''))
  return Number.isFinite(value) && value >= 0 ? value : null
}
const show = (value: number | null | undefined) => (value === null || value === undefined ? '' : String(value))

const styles = stylex.create({
  meter: { maxInlineSize: '28rem' },
})

function AmountField({ label, value, onChange, placeholder = 'No limit', narrow = false }: { label: string; value: string; onChange(next: string): void; placeholder?: string; narrow?: boolean }) {
  return <TextInput label={label} isLabelHidden size="sm" type="text" inputMode="decimal" placeholder={placeholder} value={value} onChange={onChange} width={narrow ? '5.5rem' : '8rem'} />
}

/** How much of a limit is used: a bar that turns to a warning past the warning level, and the words. */
function LimitMeter({ spent, limit, warnAt, period }: { spent: number | null; limit: number | null; warnAt: number; period: string }) {
  if (limit === null || limit <= 0 || spent === null) return null
  const used = spent / limit
  return (
    <VStack gap={1} xstyle={styles.meter}>
      <ProgressBar label={`${period} limit used`} isLabelHidden value={Math.min(spent, limit)} max={limit} variant={used >= 1 ? 'error' : used >= warnAt ? 'warning' : 'accent'} />
      <Text type="supporting" color="secondary" hasTabularNumbers>{preciseMoney(spent)} of {preciseMoney(limit)} used {period === 'Daily' ? 'today' : 'this month'}{used >= 1 ? ': new turns wait until it resets.' : ''}</Text>
    </VStack>
  )
}

/** The spending limits and per bot and agent limits, saved together. */
export function UsageLimitsPage({ prices = null, onSetPrice }: { prices?: UsagePrice[] | null; onSetPrice?(): void }) {
  const botsOn = useFeature('bots')
  const nameOf = useModelName()
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [daily, setDaily] = useState('')
  const [monthly, setMonthly] = useState('')
  const [warn, setWarn] = useState('80')
  const [perBot, setPerBot] = useState<Record<string, string>>({})
  const [perAgent, setPerAgent] = useState<Record<string, string>>({})
  const [bots, setBots] = useState<Named[]>([])
  const [agents, setAgents] = useState<Named[]>([])
  const [spent, setSpent] = useState<{ today: number | null; month: number | null }>({ today: null, month: null })
  const [uncounted, setUncounted] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let live = true
    Promise.all([
      api.getUsageLimits(),
      botsOn ? api.listBots().catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
      api.listAgents().catch(() => ({ data: [] })),
    ]).then(([limits, botList, agentList]) => {
      if (!live) return
      setDaily(show(limits.daily_usd))
      setMonthly(show(limits.monthly_usd))
      setWarn(String(Math.round(limits.warn_at * 100)))
      setPerBot(Object.fromEntries(Object.entries(limits.per_bot).map(([id, entry]) => [id, show(entry.daily_usd)])))
      setPerAgent(Object.fromEntries(Object.entries(limits.per_agent).map(([id, entry]) => [id, show(entry.daily_usd)])))
      setBots(botList.data.map((bot) => ({ id: bot.id, name: bot.name })))
      setAgents(agentList.data.map((agent) => ({ id: agent.id, name: agent.name ?? agent.id })))
      setLoaded(true)
    }, (err) => {
      if (isSignedOut(err)) return goToLogin()
      if (live) setFailed(err instanceof ApiError ? err.message : 'Could not load your limits.')
    })
    Promise.all([
      api.getUsage({ ...utcRangeDates('today'), tz: 'UTC', group: 'model' }),
      api.getUsage({ ...utcRangeDates('month'), tz: 'UTC', group: 'model' }),
    ]).then(([today, month]) => {
      if (!live) return
      setSpent({ today: today?.total?.cost_usd ?? null, month: month?.total?.cost_usd ?? null })
      setUncounted((month?.data ?? []).filter((row) => (row.unpriced_turns ?? 0) > 0).map((row) => row.key))
    }).catch(() => {})
    return () => { live = false }
  }, [botsOn])

  const save = async () => {
    setSaving(true)
    setSaved(false)
    setFailed(null)
    const entries = (values: Record<string, string>) => Object.fromEntries(Object.entries(values).flatMap(([id, text]) => {
      const amount = parseAmount(text)
      return amount === null ? [] : [[id, { daily_usd: amount }]]
    }))
    const body: UsageLimits = {
      daily_usd: parseAmount(daily),
      monthly_usd: parseAmount(monthly),
      per_bot: entries(perBot),
      per_agent: entries(perAgent),
      warn_at: Math.min(100, Math.max(1, Number.parseFloat(warn) || 80)) / 100,
    }
    try {
      await api.saveUsageLimits(body)
      setSaved(true)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setFailed(err instanceof ApiError ? err.message : 'Could not save your limits.')
    } finally {
      setSaving(false)
    }
  }

  const warnAt = Math.min(100, Math.max(1, Number.parseFloat(warn) || 80)) / 100
  // Only the bots and agents that have a limit get a row; the picker adds one.
  const limited = [
    ...bots.filter((bot) => bot.id in perBot).map((bot) => ({ ...bot, kind: 'bot' as const })),
    ...agents.filter((agent) => agent.id in perAgent).map((agent) => ({ ...agent, kind: 'agent' as const })),
  ]
  const addable = [
    ...(bots.some((bot) => !(bot.id in perBot)) ? [{ type: 'section' as const, title: 'Bots', options: bots.filter((bot) => !(bot.id in perBot)).map((bot) => ({ value: `bot:${bot.id}`, label: bot.name })) }] : []),
    ...(agents.some((agent) => !(agent.id in perAgent)) ? [{ type: 'section' as const, title: 'Agents', options: agents.filter((agent) => !(agent.id in perAgent)).map((agent) => ({ value: `agent:${agent.id}`, label: agent.name })) }] : []),
  ]
  const add = (value: string | null) => {
    if (value === null) return
    const [kind, id] = [value.slice(0, value.indexOf(':')), value.slice(value.indexOf(':') + 1)]
    if (kind === 'bot') setPerBot((cur) => ({ ...cur, [id]: '' }))
    else setPerAgent((cur) => ({ ...cur, [id]: '' }))
  }
  // Models used this month that still have no price; one that got a price since then counts from now on.
  const unpriced = uncounted.filter((model) => prices?.some((price) => price.model === model && price.source === 'none') === true)
  const drop = (kind: 'bot' | 'agent', id: string) => (kind === 'bot' ? setPerBot : setPerAgent)((cur) => Object.fromEntries(Object.entries(cur).filter(([key]) => key !== id)))

  return (
    <VStack gap={4}>
      <VStack gap={1}>
        <Heading level={3}>Limits</Heading>
        <Text type="supporting" color="secondary">US dollars. Empty means no limit.</Text>
      </VStack>
      {failed !== null && <Banner status="error" title={failed} />}
      {unpriced.length > 0 && (
        <Banner
          status="warning"
          title={`${unpriced.map(nameOf).join(', ')} ${unpriced.length === 1 ? 'has no price, so it doesn\'t' : 'have no price, so they don\'t'} count toward limits.`}
          endContent={onSetPrice !== undefined && <Button label="Set a price" size="sm" onClick={onSetPrice} />}
        />
      )}
      {loaded && (
        <>
          <SettingList label="Spending limits">
            <SettingRow title="Daily limit" description={limitReset('daily')} control={<AmountField label="Daily limit in dollars" value={daily} onChange={setDaily} />}>
              <LimitMeter spent={spent.today} limit={parseAmount(daily)} warnAt={warnAt} period="Daily" />
            </SettingRow>
            <SettingRow title="Monthly limit" description={limitReset('monthly')} control={<AmountField label="Monthly limit in dollars" value={monthly} onChange={setMonthly} />}>
              <LimitMeter spent={spent.month} limit={parseAmount(monthly)} warnAt={warnAt} period="Monthly" />
            </SettingRow>
            <SettingRow title="Warn me at" description="Inbox note at this share of a limit." control={<HStack gap={1} vAlign="center"><AmountField label="Warning level in percent" placeholder="80" value={warn} onChange={setWarn} /><Text color="secondary">%</Text></HStack>} />
          </SettingList>
          <VStack gap={2}>
            <HStack gap={3} vAlign="center" wrap="wrap">
              <Text weight="medium">Daily limit for one bot or agent</Text>
              {addable.length > 0 && <Selector label="Add a limit for" isLabelHidden placeholder="Add a limit for…" size="sm" variant="secondary" value={undefined} onChange={add} options={addable} />}
            </HStack>
            {limited.length === 0 ? <Text type="supporting" color="secondary">None yet. Bots and agents share the limits above.</Text> : (
              <SettingList label="Bot and agent limits">
                {limited.map((entry) => {
                  const values = entry.kind === 'bot' ? perBot : perAgent
                  const set = entry.kind === 'bot' ? setPerBot : setPerAgent
                  return (
                    <SettingRow
                      key={`${entry.kind}:${entry.id}`}
                      title={entry.name}
                      description={entry.kind === 'bot' ? 'Bot' : 'Agent'}
                      control={(
                        <HStack gap={1} vAlign="center">
                          <AmountField label={`${entry.name} daily limit`} value={values[entry.id] ?? ''} onChange={(next) => set((cur) => ({ ...cur, [entry.id]: next }))} />
                          <IconButton label={`Remove ${entry.name}'s limit`} tooltip="Remove" icon={<Icon icon={XMarkIcon} size="sm" />} variant="ghost" size="sm" onClick={() => drop(entry.kind, entry.id)} />
                        </HStack>
                      )}
                    />
                  )
                })}
              </SettingList>
            )}
          </VStack>
          <HStack gap={3} vAlign="center">
            <Button label="Save limits" variant="primary" isLoading={saving} onClick={() => void save()} />
            {saved && <Text type="supporting" color="secondary">Saved. It applies from the next turn.</Text>}
          </HStack>
        </>
      )}
    </VStack>
  )
}

type PriceRow = { [K in keyof UsagePrice]: UsagePrice[K] }

interface PriceDraft { input: string; output: string; cached: string }

/** Every model used, with its price per million tokens; a row saves on its own. */
export function UsagePrices({ onPrices }: { onPrices?(prices: UsagePrice[]): void }) {
  const nameOf = useModelName()
  const [prices, setPrices] = useState<UsagePrice[] | null>(null)
  const [drafts, setDrafts] = useState<Record<string, PriceDraft>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const adopt = (list: UsagePrice[]) => {
    setPrices(list)
    onPrices?.(list)
    setDrafts(Object.fromEntries(list.map((price) => [price.model, { input: show(price.input), output: show(price.output), cached: show(price.cached_input) }])))
  }
  useEffect(() => {
    let live = true
    api.listUsagePrices().then((list) => { if (live) adopt(list.data) }, (err) => {
      if (isSignedOut(err)) return goToLogin()
      if (live) setError(err instanceof ApiError ? err.message : 'Could not load prices.')
    })
    return () => { live = false }
  }, [])

  const save = async (model: string) => {
    const draft = drafts[model]
    if (draft === undefined) return
    setBusy(model)
    setError(null)
    try {
      adopt((await api.saveUsagePrice({ model, input: parseAmount(draft.input), output: parseAmount(draft.output), cached_input: parseAmount(draft.cached) })).data)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not save that price.')
    } finally {
      setBusy(null)
    }
  }
  const edit = (model: string, field: keyof PriceDraft) => (next: string) => setDrafts((cur) => ({ ...cur, [model]: { ...(cur[model] ?? { input: '', output: '', cached: '' }), [field]: next } }))
  const changed = (price: UsagePrice) => {
    const draft = drafts[price.model]
    return draft !== undefined && (draft.input !== show(price.input) || draft.output !== show(price.output) || draft.cached !== show(price.cached_input))
  }
  const field = (price: UsagePrice, key: keyof PriceDraft, name: string) => <AmountField narrow label={`${nameOf(price.model)} ${name} price`} placeholder="—" value={drafts[price.model]?.[key] ?? ''} onChange={edit(price.model, key)} />

  const columns: TableColumn<PriceRow>[] = [
    {
      key: 'model',
      header: 'Model',
      renderCell: (price) => (
        <VStack gap={0.5}>
          <Text size="sm" maxLines={1}>{nameOf(price.model)}</Text>
          <Text type="supporting" color="secondary">{price.source === 'custom' ? 'Your price' : price.source === 'catalog' ? 'Catalog price' : 'No price yet'}</Text>
        </VStack>
      ),
    },
    { key: 'input', header: 'Input', width: pixel(112), renderCell: (price) => field(price, 'input', 'input') },
    { key: 'output', header: 'Output', width: pixel(112), renderCell: (price) => field(price, 'output', 'output') },
    { key: 'cached_input', header: 'Cached', width: pixel(112), renderCell: (price) => field(price, 'cached', 'cached input') },
    { key: 'provider', header: '', width: pixel(88), align: 'end', renderCell: (price) => changed(price) ? <Button label="Save" size="sm" variant="secondary" isLoading={busy === price.model} onClick={() => void save(price.model)} /> : null },
  ]

  return (
    <VStack gap={3}>
      <VStack gap={1}>
        <Heading level={3}>Prices</Heading>
        <Text type="supporting" color="secondary">US dollars per million tokens. Your price replaces the catalog&apos;s; a model with no price is counted in tokens only. A new price applies to turns from now on.</Text>
      </VStack>
      {error !== null && <Banner status="error" title={error} />}
      {prices === null ? null : prices.length === 0
        ? <Text type="supporting" color="secondary">No models used yet.</Text>
        : <Table<PriceRow> aria-label="Model prices" density="compact" data={prices} columns={columns} idKey="model" />}
    </VStack>
  )
}

/** The whole Settings → Usage page. */
export function UsageSettingsPage() {
  const [prices, setPrices] = useState<UsagePrice[] | null>(null)
  const section = useRef<HTMLElement | null>(null)
  const showPrices = () => section.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return (
    <VStack gap={8} padding={4} width="100%" maxWidth={860}>
      <VStack gap={1}>
        <Heading level={2}>Usage</Heading>
      </VStack>
      <UsageOverview onSetPrice={showPrices} />
      <UsageLimitsPage prices={prices} onSetPrice={showPrices} />
      <VStack ref={section}><UsagePrices onPrices={setPrices} /></VStack>
    </VStack>
  )
}
