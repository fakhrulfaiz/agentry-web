'use client'

/**
 * The Bots inbox: unanswered approvals and questions across all rooms and bots' Kanban cards, with a
 * deep link back to the exact chat. Answers go through the same session event
 * path as a card in chat — there is no second approval authority here.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Item } from '@astryxdesign/core/Item'
import { Link } from '@astryxdesign/core/Link'
import { List } from '@astryxdesign/core/List'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Bot, OAIRequiredAction, Room } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { asleep, loadSnoozes, onSnoozes } from '@/inbox/snoozes'
import { SnoozeButton } from '@/ui/shared/SnoozeButton'
import { announceBotRosterChanged } from './bot-roster-events'
import { chatHref } from './room-navigation'
import { approvalsIn, roomTitle, type RoomApproval } from './room-status'

export type Need = RoomApproval & { roomId: string; roomName: string; botName: string; botId?: string; href: string; /** A question to answer in the chat, not an approval to approve or deny. */ isQuestion?: boolean; /** From a Kanban card's chat, which is no room. */ isCard?: boolean }

/** The Inbox's name for a need, for its sleep. */
export const needKey = (need: Pick<Need, 'actionId'>): string => `need:${need.actionId}`

export interface NeedsSnapshot {
  rooms: Room[]
  bots: Bot[]
  needs: Need[]
  /** What would need you, but sleeps until later. */
  snoozed: Need[]
  /** Rooms whose last stored line arrived while the room was busy, i.e. waits for the next turn. */
  queued: Map<string, number>
  /** `created_at` of each room's last stored line, for sidebar activity times. */
  lastAt: Map<string, string>
  /** The last spoken line (yours or the bot's) of each room, for one-line previews. */
  lastText: Map<string, string>
}

/** A card's chat belongs to no room, so its questions come from the board. An older API or a failed list adds nothing. */
async function cardNeeds(bots: readonly Bot[]): Promise<Need[]> {
  try {
    const cards = (await api.listKanbanCards(false)).data.filter((card) => card.needs_you === true)
    const found = await Promise.all(
      cards.map(async (card): Promise<Need[]> => {
        const bot = bots.find((candidate) => candidate.id === card.assignee)
        const sessionId = card.runs.at(-1)?.session_id
        if (bot === undefined || sessionId === undefined || sessionId === '') return []
        const session = await api.getSession(sessionId)
        return session.required_actions
          .filter((action): action is Extract<OAIRequiredAction, { type: 'approval' }> => action.type === 'approval')
          .map((action) => ({
            sessionId, actionId: action.id, prompt: action.prompt,
            roomId: `card:${card.id}`, roomName: card.title, botName: bot.name, botId: bot.id,
            href: `/bots/chat/${encodeURIComponent(sessionId)}`,
            isCard: true,
            ...(action.kind === 'user_question' ? { isQuestion: true } : {}),
          }))
      }),
    )
    return found.flat()
  } catch {
    return []
  }
}

/** Reads unanswered cards from the owning sessions; a stored approval line alone is not proof it is still pending. */
export async function collectNeeds(): Promise<NeedsSnapshot> {
  const [allRooms, bots, sleeping] = await Promise.all([api.listRooms(), api.listBots(), loadSnoozes()])
  // Only one-bot chats are shown; group rooms are retired from the web app.
  const rooms = { data: allRooms.data.filter((room) => room.kind === 'dm') }
  const queued = new Map<string, number>()
  const lastAt = new Map<string, string>()
  const lastText = new Map<string, string>()
  // Rooms load in parallel; results are merged in room order so the output is stable.
  const perRoom = await Promise.all(
    rooms.data.map(async (room) => {
      const roomNeeds: Need[] = []
      const messages = (await api.listRoomMessages(room.id)).data
      const last = messages.at(-1)
      if (last !== undefined) lastAt.set(room.id, last.created_at)
      const spoken = messages.findLast((message) => message.role === 'user' || message.role === 'assistant')
      if (spoken !== undefined) lastText.set(room.id, spoken.text)
      if (room.busy && last?.role === 'user') queued.set(room.id, 1)
      const found = await Promise.all(
        approvalsIn(messages).map(async (approval) => {
          const session = await api.getSession(approval.sessionId)
          const live = session.required_actions.find(
            (action: OAIRequiredAction): action is Extract<OAIRequiredAction, { type: 'approval' }> =>
              action.type === 'approval' && action.id === approval.actionId,
          )
          if (live === undefined) return null
          const line = messages.find((candidate) => candidate.session_id === approval.sessionId && candidate.author.kind === 'bot')
          const botId = line !== undefined && 'bot_id' in line.author ? line.author.bot_id : undefined
          const bot = bots.data.find((candidate) => candidate.id === botId)
          return { ...approval, roomId: room.id, roomName: roomTitle(room, bots.data), botName: bot?.name ?? 'A bot', ...(live.kind === 'user_question' ? { isQuestion: true } : {}), ...(bot === undefined ? {} : { botId: bot.id }), href: chatHref(room.member_bot_ids[0] ?? '', approval.sessionId, room.id) } as Need
        }),
      )
      for (const need of found) if (need !== null) roomNeeds.push(need)
      return roomNeeds
    }),
  )
  const found: Need[] = [...perRoom.flat(), ...(await cardNeeds(bots.data))]
  const needs = found.filter((need, index) => found.findIndex((other) => other.actionId === need.actionId) === index)
  return {
    rooms: rooms.data,
    bots: bots.data,
    needs: needs.filter((need) => asleep(sleeping, needKey(need)) === undefined),
    snoozed: needs.filter((need) => asleep(sleeping, needKey(need)) !== undefined),
    queued,
    lastAt,
    lastText,
  }
}

export function NeedsYouPanel({ hideWhenEmpty = false, only, isSnoozed = false }: { hideWhenEmpty?: boolean; /** Shows what sleeps instead. */ isSnoozed?: boolean; /** Shows only the needs this accepts (the Inbox's From picker). */ only?: (need: Need) => boolean }) {
  const [allNeeds, setNeeds] = useState<Need[]>([])
  const [loaded, setLoaded] = useState(false)
  const needs = only === undefined ? allNeeds : allNeeds.filter(only)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const result = await collectNeeds()
      setNeeds(isSnoozed ? result.snoozed : result.needs)
      setError(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load your bots’ needs.')
    } finally {
      setLoaded(true)
    }
  }, [isSnoozed])
  useEffect(() => {
    void load()
    return onSnoozes(() => void load())
  }, [load])

  const answer = async (need: Need, decision: 'approve' | 'deny') => {
    try {
      await api.answerAction(need.sessionId, need.actionId, { decision })
      announceBotRosterChanged()
      await load()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not answer that card.')
    }
  }

  // In the messenger sidebar an empty inbox is no section at all, spinner included.
  if (hideWhenEmpty && error === null && (!loaded || needs.length === 0)) return null
  if (!loaded) return <Spinner size="sm" label="Checking your bots…" aria-label="Checking your bots" />
  return (
    <VStack gap={1}>
      <Text type="supporting" color="secondary">{isSnoozed ? 'Snoozed' : 'Needs you'} {needs.length > 0 ? `(${needs.length})` : ''}</Text>
      {error !== null && <Banner status="error" title={error} />}
      {needs.length === 0 ? (
        <Text type="supporting" color="secondary">Nothing needs you right now.</Text>
      ) : (
        <List header={isSnoozed ? 'Snoozed' : 'Needs you'} density="compact" hasDividers>
          {needs.map((need) => (
            <Item
              key={need.actionId}
              as="li"
              label={<Link href={need.href}>{need.roomName}</Link>}
              description={`${need.botName}: ${need.prompt}`}
              endContent={need.isQuestion
                // A question has options or free text, which the chat's card takes; Approve would be refused.
                ? <HStack gap={1} vAlign="center"><SnoozeButton id={needKey(need)} name={need.roomName} /><Button label="Answer" size="sm" variant="primary" href={need.href} /></HStack>
                : (
                  <HStack gap={1} vAlign="center">
                    <SnoozeButton id={needKey(need)} name={need.roomName} />
                    <VStack gap={1}>
                      <Button label="Approve" size="sm" variant="primary" onClick={() => void answer(need, 'approve')} />
                      <Button label="Deny" size="sm" variant="secondary" onClick={() => void answer(need, 'deny')} />
                    </VStack>
                  </HStack>
                )}
            />
          ))}
        </List>
      )}
    </VStack>
  )
}
