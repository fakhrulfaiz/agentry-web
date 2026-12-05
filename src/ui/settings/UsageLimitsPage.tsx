'use client'

/**
 * Settings → Usage & limits: daily and monthly spending limits, a warning level, a daily limit per bot and per
 * agent, and the price of each model used (USD per million tokens; a custom price replaces the catalog's).
 * An empty field means no limit. A limit applies from the next turn; a running turn always finishes.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { UsageLimits, UsagePrice } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

interface Named { id: string; name: string }

/** "" or junk is no limit; otherwise the number, never negative. */
export function parseAmount(text: string): number | null {
  const value = Number.parseFloat(text.trim().replace(/^\$/, ''))
  return Number.isFinite(value) && value >= 0 ? value : null
}
const show = (value: number | null | undefined) => (value === null || value === undefined ? '' : String(value))

function AmountField({ label, value, onChange, placeholder = 'No limit' }: { label: string; value: string; onChange(next: string): void; placeholder?: string }) {
  return <TextInput label={label} isLabelHidden size="sm" type="text" inputMode="decimal" placeholder={placeholder} value={value} onChange={onChange} />
}

function PriceRow({ price, onSaved }: { price: UsagePrice; onSaved(next: UsagePrice[]): void }) {
  const [input, setInput] = useState(show(price.input))
  const [output, setOutput] = useState(show(price.output))
  const [cached, setCached] = useState(show(price.cached_input))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const source = price.source === 'custom' ? 'Your price' : price.source === 'catalog' ? 'Catalog price' : 'No price yet'
  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      onSaved((await api.saveUsagePrice({ model: price.model, input: parseAmount(input), output: parseAmount(output), cached_input: parseAmount(cached) })).data)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not save that price.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <SettingRow title={price.model} description={`${source} · USD per million tokens`}>
      <HStack gap={2} wrap="wrap" vAlign="end">
        <AmountField label={`${price.model} input price`} placeholder="Input" value={input} onChange={setInput} />
        <AmountField label={`${price.model} output price`} placeholder="Output" value={output} onChange={setOutput} />
        <AmountField label={`${price.model} cached input price`} placeholder="Cached" value={cached} onChange={setCached} />
        <Button label="Save price" size="sm" variant="secondary" isLoading={busy} onClick={() => void save()} />
      </HStack>
      {error !== null && <Text type="supporting" color="secondary">{error}</Text>}
    </SettingRow>
  )
}

export function UsageLimitsPage() {
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [daily, setDaily] = useState('')
  const [monthly, setMonthly] = useState('')
  const [warn, setWarn] = useState('80')
  const [perBot, setPerBot] = useState<Record<string, string>>({})
  const [perAgent, setPerAgent] = useState<Record<string, string>>({})
  const [bots, setBots] = useState<Named[]>([])
  const [agents, setAgents] = useState<Named[]>([])
  const [prices, setPrices] = useState<UsagePrice[]>([])
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let live = true
    Promise.all([
      api.getUsageLimits(),
      api.listBots().catch(() => ({ data: [] })),
      api.listAgents().catch(() => ({ data: [] })),
      api.listUsagePrices().catch(() => ({ data: [] as UsagePrice[] })),
    ]).then(([limits, botList, agentList, priceList]) => {
      if (!live) return
      setDaily(show(limits.daily_usd))
      setMonthly(show(limits.monthly_usd))
      setWarn(String(Math.round(limits.warn_at * 100)))
      setPerBot(Object.fromEntries(Object.entries(limits.per_bot).map(([id, entry]) => [id, show(entry.daily_usd)])))
      setPerAgent(Object.fromEntries(Object.entries(limits.per_agent).map(([id, entry]) => [id, show(entry.daily_usd)])))
      setBots(botList.data.map((bot) => ({ id: bot.id, name: bot.name })))
      setAgents(agentList.data.map((agent) => ({ id: agent.id, name: agent.name ?? agent.id })))
      setPrices(priceList.data)
      setLoaded(true)
    }, (err) => {
      if (isSignedOut(err)) return goToLogin()
      if (live) setFailed(err instanceof ApiError ? err.message : 'Could not load your limits.')
    })
    return () => { live = false }
  }, [])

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

  return (
    <VStack gap={5} padding={4} width="100%" maxWidth={720}>
      <VStack gap={1}>
        <Heading level={2}>Usage &amp; limits</Heading>
        <Text type="supporting" color="secondary">Limits are in US dollars and apply from the next turn. A turn that is already running always finishes. Leave a field empty for no limit.</Text>
      </VStack>
      {failed !== null && <Banner status="error" title={failed} />}
      {loaded && (
        <>
          <SettingList label="Spending limits">
            <SettingRow title="Daily limit" description="Across everything you run, per day."><AmountField label="Daily limit in dollars" value={daily} onChange={setDaily} /></SettingRow>
            <SettingRow title="Monthly limit" description="Across everything you run, per calendar month."><AmountField label="Monthly limit in dollars" value={monthly} onChange={setMonthly} /></SettingRow>
            <SettingRow title="Warn me at" description="You get an Inbox note once per period when use crosses this share of a limit (percent)."><AmountField label="Warning level in percent" placeholder="80" value={warn} onChange={setWarn} /></SettingRow>
          </SettingList>
          {bots.length > 0 && (
            <VStack gap={2}>
              <Heading level={3}>Per bot, daily</Heading>
              <SettingList label="Bot limits">
                {bots.map((bot) => (
                  <SettingRow key={bot.id} title={bot.name} control={<AmountField label={`${bot.name} daily limit`} value={perBot[bot.id] ?? ''} onChange={(next) => setPerBot((cur) => ({ ...cur, [bot.id]: next }))} />} />
                ))}
              </SettingList>
            </VStack>
          )}
          {agents.length > 0 && (
            <VStack gap={2}>
              <Heading level={3}>Per agent, daily</Heading>
              <SettingList label="Agent limits">
                {agents.map((agent) => (
                  <SettingRow key={agent.id} title={agent.name} control={<AmountField label={`${agent.name} daily limit`} value={perAgent[agent.id] ?? ''} onChange={(next) => setPerAgent((cur) => ({ ...cur, [agent.id]: next }))} />} />
                ))}
              </SettingList>
            </VStack>
          )}
          <HStack gap={3} vAlign="center">
            <Button label="Save limits" variant="primary" isLoading={saving} onClick={() => void save()} />
            {saved && <Text type="supporting" color="secondary">Saved. It applies from the next turn.</Text>}
          </HStack>
          <VStack gap={2}>
            <Heading level={3}>Prices</Heading>
            <Text type="supporting" color="secondary">What a million tokens cost per model. A model with no price is counted in tokens only. Changing a price does not rewrite past costs.</Text>
            {prices.length === 0 ? <Text type="supporting">No models used yet.</Text> : (
              <SettingList label="Model prices">
                {prices.map((price) => <PriceRow key={price.model} price={price} onSaved={setPrices} />)}
              </SettingList>
            )}
          </VStack>
        </>
      )}
    </VStack>
  )
}
