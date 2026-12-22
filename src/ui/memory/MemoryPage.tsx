'use client'

/**
 * Memory page: pick an agent or bot, then what it remembers about you and your work, what waits for review, its
 * learned skills and its settings. Inside a page scope only the scope's sources (in Bot mode, the bots) are offered.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { BookOpenIcon } from '@heroicons/react/24/outline'
import { useEffect, useMemo, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { AgentLearningSettings, Bot, OAIAgent } from '@/api/types'
import { useFeature } from '@/ui/shell/features'
import { goToLogin } from '@/chat/use-conversation'
import { LearningSection, NO_LEARNING } from '@/ui/agents/LearningSection'
import { PageTitle, PAGE_PADDING } from '@/ui/shared/PageTitle'
import { usePageScope } from '@/ui/shared/page-scope'
import { useCachedState } from '@/ui/page-cache'

type Choice = { id: string; kind: 'bot' | 'agent'; name: string; description: string | null; learning: AgentLearningSettings; isBot: boolean; isCrowned: boolean }

const BOT_LEARNING: AgentLearningSettings = { enabled: true, memory: true, auto_approve: false }

function toChoice(agent: OAIAgent | Bot, kind: 'bot' | 'agent'): Choice {
  return {
    id: agent.id,
    kind,
    name: agent.name ?? agent.id,
    description: agent.description ?? null,
    learning: kind === 'bot' ? BOT_LEARNING : ((agent as OAIAgent).learning ?? NO_LEARNING),
    isBot: kind === 'bot',
    isCrowned: kind === 'bot' && (agent as Bot).crowned === true,
  }
}

export function MemoryPage() {
  const botsOn = useFeature('bots')
  const [choices, setChoices] = useCachedState<Choice[]>('memory.choices')
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | undefined>(undefined)
  const [saving, setSaving] = useState(false)
  const scope = usePageScope()

  useEffect(() => {
    let alive = true
    Promise.all([botsOn ? api.listBots() : Promise.resolve({ data: [] as Bot[] }), api.listAgents()])
      .then(([bots, agents]) => {
        if (!alive) return
        const botIds = new Set(bots.data.map((b) => b.id))
        const next: Choice[] = [
          ...bots.data.map((b) => toChoice(b, 'bot')),
          ...agents.data.filter((a) => !botIds.has(a.id)).map((a) => toChoice(a, 'agent')),
        ]
        setChoices(next)
        setSelected((current) => (current && next.some((c) => c.id === current) ? current : next[0]?.id))
      })
      .catch((err) => {
        if (isSignedOut(err)) return goToLogin()
        if (alive) setError(err instanceof ApiError ? err.message : 'Could not load agents.')
      })
    return () => { alive = false }
  }, [botsOn])

  const inScope = useMemo(() => (scope === null ? null : new Set(scope.sources.map((s) => s.id))), [scope])
  const offered = useMemo(() => (choices === null || inScope === null ? choices : choices.filter((c) => inScope.has(c.id))), [choices, inScope])
  const current = useMemo(() => offered?.find((c) => c.id === selected) ?? offered?.[0] ?? null, [offered, selected])

  // A bot's New skills choice is not in the bot list: read it from its learning settings.
  const botId = current?.isBot ? current.id : null
  useEffect(() => {
    if (botId === null) return
    let alive = true
    Promise.resolve().then(() => api.getLearning(botId)).then((value) => {
      const auto = value.settings?.auto_approve === true
      if (alive) setChoices((prev) => prev?.map((c) => c.id === botId ? { ...c, learning: { ...BOT_LEARNING, auto_approve: auto } } : c) ?? prev)
    }, () => {})
    return () => { alive = false }
  }, [botId])

  async function saveLearning(next: AgentLearningSettings) {
    if (!current || current.isCrowned) return
    setSaving(true)
    try {
      const updated = await api.updateAgent(current.id, { learning: next })
      setChoices((prev) => prev?.map((c) => c.id === current.id ? { ...c, learning: updated.learning ?? next } : c) ?? prev)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not save learning settings.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ width: '100%', maxWidth: 980, margin: '0 auto', padding: PAGE_PADDING }}>
      <VStack gap={5}>
        <VStack gap={1}>
          <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
            <PageTitle>Memory</PageTitle>
            {offered !== null && offered.length > 0 && (
              <Selector
                label="Agent or bot"
                isLabelHidden
                width="16rem"
                value={current?.id}
                onChange={(value) => { if (typeof value === 'string') setSelected(value) }}
                options={offered.map((c) => ({ value: c.id, label: c.name, description: c.kind === 'bot' ? 'Bot' : 'Agent' }))}
              />
            )}
          </HStack>
          {current && (current.description !== null || saving) && (
            <Text type="supporting" color="secondary">{[current.description, saving ? 'Saving…' : null].filter(Boolean).join(' · ')}</Text>
          )}
        </VStack>

        {error && <Banner status="error" title={error} isDismissable dismissLabel="Hide" onDismiss={() => setError(null)} />}

        {choices === null && !error && <Skeleton height={160} />}

        {offered !== null && offered.length === 0 && (
          <VStack gap={2} padding={6} hAlign="center">
            <Icon icon={BookOpenIcon} color="secondary" />
            <Text color="secondary">{scope === null ? 'No agents or bots yet.' : 'No bots yet.'}</Text>
          </VStack>
        )}

        {current && (
          <LearningSection
            key={current.id}
            layout="page"
            agentId={current.id}
            value={current.learning}
            onChange={(next) => {
              setChoices((prev) => prev?.map((c) => c.id === current.id ? { ...c, learning: next } : c) ?? prev)
              void saveLearning(next)
            }}
            hasForcedLearning={current.isBot}
            isSettingsHidden={current.isCrowned}
          />
        )}
      </VStack>
    </div>
  )
}
