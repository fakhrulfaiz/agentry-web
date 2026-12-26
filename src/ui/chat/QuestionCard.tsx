'use client'

import { Avatar } from '@astryxdesign/core/Avatar'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { CheckboxList, CheckboxListItem } from '@astryxdesign/core/CheckboxList'
import { HStack } from '@astryxdesign/core/HStack'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState, type FormEvent } from 'react'
import { ApiError } from '@/api/client'
import type { AskUserQuestionItem, OAIApprovalAction } from '@/api/types'
import type { ActionAnswer } from '@/chat/use-conversation'
import { useFocusFirstControl } from './focus'

interface Reply {
  selected: string[]
  custom: string
}

/** The questions to show: the action's own list, or one built from its prompt and options. */
function questionsOf(action: OAIApprovalAction): AskUserQuestionItem[] {
  if (action.questions && action.questions.length > 0) return action.questions
  return [{ id: action.id, question: action.prompt, options: action.options.map((label) => ({ label })) }]
}

interface ApprovalView {
  /** The buttons, in order: approve, always approve, reject, always reject. */
  labels: string[]
  approve: string
  subject: { name: string; icon?: string }
}

/** The approval a question asks (its intent names the buttons and the subject), or `null` for an ordinary question. */
function approvalOf(action: OAIApprovalAction): ApprovalView | null {
  const questions = action.questions ?? []
  const intent = questions.length === 1 ? questions[0].intent : undefined
  if (intent?.kind !== 'approval') return null
  const subject = intent.subject as { name?: unknown; icon?: unknown } | undefined
  if (typeof intent.approve !== 'string' || typeof intent.reject !== 'string' || typeof subject?.name !== 'string') return null
  const remember = (intent.remember ?? {}) as { approve?: unknown; reject?: unknown }
  const labels = [intent.approve, remember.approve, intent.reject, remember.reject].filter((l): l is string => typeof l === 'string')
  return { labels, approve: intent.approve, subject: { name: subject.name, ...(typeof subject.icon === 'string' ? { icon: subject.icon } : {}) } }
}

/** Whether a question is an approval: a typed line never answers it. */
export const isApprovalQuestion = (action: OAIApprovalAction): boolean => (action.questions ?? []).some((q) => q.intent?.kind === 'approval')

/** What Agentry says when computer use is first used (DSH's own text points to a page Agentry does not have). */
const FIRST_USE_ID = 'cua-first-use'
const FIRST_USE_TEXT =
  "Agentry can now use apps on this computer when a bot or agent has This computer's screen on. It asks before using an app; Stop ends what it is doing. Turn it off, or remove apps, in the bot's or agent's Computer section."

const EMPTY: Reply = { selected: [], custom: '' }

function payloadOf(questions: AskUserQuestionItem[], replies: Record<string, Reply>) {
  const one = (q: AskUserQuestionItem) => {
    const r = replies[q.id] ?? EMPTY
    const custom = r.custom.trim()
    // A single-choice typed answer replaces the pick; a multi-select one adds to the picks.
    return { selected: custom && !q.multiSelect ? [] : r.selected, ...(custom ? { custom } : {}) }
  }
  if (questions.length === 1) return one(questions[0])
  return { answers: questions.map((q) => ({ id: q.id, ...one(q) })) }
}

/** A line typed in the composer while the question waits: the answer to every question it asks. */
export function typedAnswer(action: OAIApprovalAction, text: string): ActionAnswer {
  const questions = questionsOf(action)
  const replies = Object.fromEntries(questions.map((q) => [q.id, { selected: [], custom: text }]))
  return { decision: 'answer', payload: payloadOf(questions, replies) }
}

/**
 * A question from the agent: pick an option or type an answer, then Send; Skip
 * declines. Focus moves to the first control when it appears.
 */
export function QuestionCard({
  action,
  answer,
}: {
  action: OAIApprovalAction
  answer(actionId: string, a: ActionAnswer): Promise<void>
}) {
  const approval = approvalOf(action)
  if (approval) return <ChoiceCard action={action} answer={answer} labels={approval.labels} approve={approval.approve} subject={approval.subject} />
  if (action.questions?.length === 1 && action.questions[0].id === FIRST_USE_ID) {
    const q = action.questions[0]
    return <ChoiceCard action={action} answer={answer} labels={(q.options ?? []).map((o) => o.label)} approve={q.options?.[0]?.label ?? ''} detail={FIRST_USE_TEXT} />
  }
  return <TypedQuestionCard action={action} answer={answer} />
}

/** A question answered by one button: an approval (with the app's icon and name) or a notice with one option. */
function ChoiceCard({ action, answer, labels, approve, subject, detail }: {
  action: OAIApprovalAction
  answer(actionId: string, a: ActionAnswer): Promise<void>
  labels: string[]
  approve: string
  subject?: { name: string; icon?: string }
  detail?: string
}) {
  const ref = useFocusFirstControl<HTMLElement>()
  const q = action.questions?.[0]
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function pick(label: string) {
    if (busy) return
    setBusy(label)
    setError(null)
    try {
      await answer(action.id, { decision: 'answer', payload: { selected: [label] } })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send your answer. Try again.')
      setBusy(null)
    }
  }

  const shown = detail ?? q?.detail
  return (
    <Card padding={4} width="100%">
      <VStack ref={ref} gap={3} role="group" aria-label="Question">
        <HStack gap={2} vAlign="center">
          {subject && <Avatar src={subject.icon} name={subject.name} size={24} shape="rounded" tooltip={false} />}
          <Text type="label" weight="semibold">{q?.question ?? action.prompt}</Text>
        </HStack>
        {shown && <Text type="supporting" color="secondary">{shown}</Text>}
        <HStack gap={2} wrap="wrap">
          {labels.map((label) => (
            <Button
              key={label}
              label={label}
              variant={label === approve ? 'primary' : 'ghost'}
              isDisabled={busy !== null && busy !== label}
              isLoading={busy === label}
              onClick={() => void pick(label)}
            />
          ))}
        </HStack>
        {error && <Text type="supporting" role="alert">{error}</Text>}
      </VStack>
    </Card>
  )
}

function TypedQuestionCard({
  action,
  answer,
}: {
  action: OAIApprovalAction
  answer(actionId: string, a: ActionAnswer): Promise<void>
}) {
  const ref = useFocusFirstControl<HTMLElement>()
  const questions = questionsOf(action)
  const [replies, setReplies] = useState<Record<string, Reply>>({})
  const [busy, setBusy] = useState<'answer' | 'deny' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const update = (id: string, patch: Partial<Reply>) =>
    setReplies((prev) => ({ ...prev, [id]: { ...EMPTY, ...prev[id], ...patch } }))
  const complete = questions.every((q) => {
    const r = replies[q.id]
    return Boolean(r && (r.selected.length > 0 || r.custom.trim()))
  })

  async function send(decision: 'answer' | 'deny') {
    if (busy) return
    setBusy(decision)
    setError(null)
    try {
      await answer(action.id, decision === 'answer' ? { decision, payload: payloadOf(questions, replies) } : { decision })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send your answer. Try again.')
      setBusy(null)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (complete) void send('answer')
  }

  return (
    <Card padding={4} width="100%">
      <form onSubmit={submit}>
        <VStack ref={ref} gap={4} role="group" aria-label="Question">
          {questions.map((q) => {
            const reply = replies[q.id] ?? EMPTY
            const options = q.options ?? []
            return (
              <VStack key={q.id} gap={2}>
                {options.length > 0 && q.multiSelect ? (
                  <CheckboxList label={q.question} description={q.detail} value={reply.selected} onChange={(v) => update(q.id, { selected: v })}>
                    {options.map((o) => (
                      <CheckboxListItem key={o.label} value={o.label} label={o.label} description={o.description} />
                    ))}
                  </CheckboxList>
                ) : options.length > 0 ? (
                  <RadioList label={q.question} description={q.detail} value={reply.selected[0] ?? ''} onChange={(v) => update(q.id, { selected: [v], custom: '' })}>
                    {options.map((o) => (
                      <RadioListItem key={o.label} value={o.label} label={o.label} description={o.description} />
                    ))}
                  </RadioList>
                ) : (
                  <Text type="label" weight="semibold">
                    {q.question}
                  </Text>
                )}
                <TextInput
                  label={options.length > 0 ? 'Or type your own answer' : 'Your answer'}
                  value={reply.custom}
                  onChange={(v) => update(q.id, { custom: v, ...(v.trim() && !q.multiSelect ? { selected: [] } : {}) })}
                />
              </VStack>
            )
          })}
          <HStack gap={2}>
            <Button label="Send answer" variant="primary" type="submit" isDisabled={!complete || busy === 'deny'} isLoading={busy === 'answer'} />
            <Button label="Skip" variant="ghost" isDisabled={busy === 'answer'} isLoading={busy === 'deny'} onClick={() => void send('deny')} />
          </HStack>
          {error && (
            <Text type="supporting" role="alert">
              {error}
            </Text>
          )}
        </VStack>
      </form>
    </Card>
  )
}
