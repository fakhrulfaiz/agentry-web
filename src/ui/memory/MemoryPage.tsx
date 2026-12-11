'use client'

/**
 * Memory page: pick an agent or bot and manage what it remembers (notes, learned skills,
 * pending review). Reuses the same per-agent learning data as the agent editor / bot details.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Heading } from '@astryxdesign/core/Heading'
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
import { goToLogin } from '@/chat/use-conversation'
import { LearningSection, NO_LEARNING } from '@/ui/agents/LearningSection'
import { PageTitle, PAGE_PADDING } from '@/ui/shared/PageTitle'

type Choice = { id: string; kind: 'bot' | 'agent'; name: string; description: string | null; learning: AgentLearningSettings; isBot: boolean }

const BOT_LEARNING: AgentLearningSettings = { enabled: true, memory: true, auto_approve: false }

function toChoice(agent: OAIAgent | Bot, kind: 'bot' | 'agent'): Choice {
  return {
    id: agent.id,
    kind,
    name: agent.name ?? agent.id,
    description: agent.description ?? null,
    learning: kind === 'bot' ? BOT_LEARNING : ((agent as OAIAgent).learning ?? NO_LEARNING),
    isBot: kind === 'bot',
  }
}

export function MemoryPage() {
  const [choices, setChoices] = useState<Choice[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | undefined>(undefined)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let alive = true
    Promise.all([api.listBots(), api.listAgents()])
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
  }, [])

  const current = useMemo(() => choices?.find((c) => c.id === selected) ?? null, [choices, selected])

  async function saveLearning(next: AgentLearningSettings) {
    if (!current || current.isBot) return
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
      <VStack gap={6}>
        <VStack gap={2}>
          <PageTitle>Memory</PageTitle>
          <Text type="supporting" color="secondary">
            What each agent or bot remembers from your chats, and the skills it learned. Pick one to review and manage its memory.
          </Text>
        </VStack>

        {error && <Banner status="error" title={error} isDismissable dismissLabel="Hide" onDismiss={() => setError(null)} />}

        {choices === null && !error && <Skeleton height={160} />}

        {choices !== null && choices.length === 0 && (
          <VStack gap={2} padding={6} hAlign="center">
            <Icon icon={BookOpenIcon} color="secondary" />
            <Text color="secondary">No agents or bots yet.</Text>
          </VStack>
        )}

        {choices !== null && choices.length > 0 && (
          <VStack gap={5}>
            <Selector
              label="Agent or bot"
              value={selected}
              onChange={(value) => { if (typeof value === 'string') setSelected(value) }}
              options={choices.map((c) => ({ value: c.id, label: c.name, description: c.kind === 'bot' ? 'Bot' : 'Agent' }))}
            />

            {current && (
              <VStack gap={4}>
                <HStack gap={2} vAlign="center">
                  <VStack gap={0}>
                    <Heading level={2}>{current.name}</Heading>
                    <Text type="supporting" color="secondary">{current.kind === 'bot' ? 'Bot' : 'Agent'}{current.description ? ` · ${current.description}` : ''}</Text>
                  </VStack>
                  {saving && <Text type="supporting" color="secondary">Saving…</Text>}
                </HStack>

                <LearningSection
                  key={current.id}
                  agentId={current.id}
                  value={current.learning}
                  onChange={(next) => {
                    setChoices((prev) => prev?.map((c) => c.id === current.id ? { ...c, learning: next } : c) ?? prev)
                    void saveLearning(next)
                  }}
                  isSettingsHidden={current.isBot}
                />
              </VStack>
            )}
          </VStack>
        )}
      </VStack>
    </div>
  )
}
