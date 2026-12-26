'use client'

/**
 * Starts evolution from a saved agent. The dialog only chooses the optional
 * steps and creates the bot copy; the maker agent owns the rest of the work
 * through its own tools and the usual approval cards.
 */
import { availableIds } from '@/api/model-options'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useRouter } from 'next/navigation'
import { type FormEvent, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { OAIAgent } from '@/api/types'
import { setPendingFirst } from '@/chat/pending-first'
import { goToLogin } from '@/chat/use-conversation'
import { brainLabel, brainOf, isOutside } from '@/coding/brain'
import { useHarnesses } from '@/coding/use-harnesses'
import { readModelCookie } from '@/ui/chat/model-cookie'
import { SESSIONS_CHANGED } from '@/ui/shell/session-actions'
import { FormDialog } from '@/ui/shared/FormDialog'

const MAKER_AGENT_ID = 'maker'

/** Every step is optional; the copy itself is the basis and is not a choice. */
const STEPS = [
  { id: 'memory', label: 'Seed memory', description: 'Copy approved notes from the source agent into the bot’s own memory.' },
  { id: 'room', label: 'Open its chat', description: 'Open its own chat and send its greeting.' },
  { id: 'schedule', label: 'Proactive schedule', description: 'Post a recurring result into its chat.' },
] as const

type StepId = (typeof STEPS)[number]['id']

export function EvolutionDialog({ agent, isOpen, onClose }: { agent: OAIAgent | null; isOpen: boolean; onClose(): void }) {
  const router = useRouter()
  const [chosen, setChosen] = useState<Record<StepId, boolean>>({ memory: false, room: false, schedule: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const chosenBrain = agent === null ? null : brainOf(agent)
  const own = isOutside(chosenBrain) ? chosenBrain : null
  const list = useHarnesses(own !== null)

  const toggle = (id: StepId, value: boolean) => setChosen((current) => ({ ...current, [id]: value }))

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (agent === null || busy) return
    setBusy(true)
    setError(null)
    try {
      // The copy is always made; the maker handles only the steps ticked here.
      const [bot, models] = await Promise.all([
        api.createBot({ source_agent_id: agent.id, name: agent.name || undefined }),
        api.models(),
      ])
      const defaultModel = readModelCookie()
      if (defaultModel && agent.runs_on == null) {
        try { await api.updateAgent(bot.id, { model: defaultModel }) } catch { /* keep the created bot */ }
      }
      const steps = STEPS.filter((step) => chosen[step.id]).map((step) => step.label.toLowerCase())
      const text = [
        `Evolve saved agent ${agent.id} ("${agent.name || 'Untitled agent'}") into bot ${bot.id} (@${bot.handle}). The copy is already made.`,
        `Optional steps to consider: ${steps.length > 0 ? steps.join(', ') : 'none'}.`,
        'Read the source with agent_get, propose a short plan and wait for my yes before using any bot tool. Never change the source agent.',
      ].join(' ')
      const session = await api.createSession({ agentId: MAKER_AGENT_ID, model: availableIds(models)[0] ?? '', text })
      setPendingFirst(session.id, { text, startLabel: 'Starting maker…' })
      window.dispatchEvent(new Event(SESSIONS_CHANGED))
      onClose()
      router.push(`/c/${encodeURIComponent(session.id)}`)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not start evolution.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormDialog
      isOpen={isOpen}
      onClose={onClose}
      title={`Make a bot from ${agent?.name || 'this agent'}`}
      width={520}
      note={error ?? undefined}
      isBusy={busy}
      action={{ label: 'Make bot', isLoading: busy, isDisabled: busy }}
      onSubmit={(event) => void submit(event)}
    >
      <VStack gap={2}>
        <Text type="supporting" color="secondary">
          {agent?.name || 'Untitled agent'} · {own === null ? agent?.model || 'default model' : brainLabel(own, list)}
        </Text>
        {STEPS.map((step) => (
          <CheckboxInput
            key={step.id}
            label={step.label}
            description={step.description}
            value={chosen[step.id]}
            onChange={(value) => toggle(step.id, value)}
            isDisabled={busy}
          />
        ))}
      </VStack>
    </FormDialog>
  )
}
