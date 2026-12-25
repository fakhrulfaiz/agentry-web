'use client'

/** The header chat switcher of one bot: open, start, rename or delete chats, one or many (Select). */
import { Button } from '@astryxdesign/core/Button'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { List, ListItem } from '@astryxdesign/core/List'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import { Popover } from '@astryxdesign/core/Popover'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { ChevronDownIcon, PlusIcon, SparklesIcon } from '@heroicons/react/24/outline'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Room } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'
import { announceBotRosterChanged } from './bot-roster-events'
import { chatHref, everyChat } from './room-navigation'

/** Unnamed chats are told apart by when they started, e.g. "5 Dec, 09:14". */
const CHAT_DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const SHORT_DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })
const SHORT_TIME = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })

const styles = stylex.create({
  scroll: { maxHeight: 340, overflowY: 'auto', minHeight: 0 },
})

export const chatTitle = (chat: Room) => chat.name ?? `Chat · ${CHAT_DATE.format(new Date(chat.created_at))}`

const GROUPS = ['Today', 'Yesterday', 'Previous 7 days', 'Older'] as const

/** Which group a chat's last activity falls in. */
function groupOf(iso: string, now: Date): (typeof GROUPS)[number] {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const at = new Date(iso).getTime()
  if (at >= start) return 'Today'
  if (at >= start - 86_400_000) return 'Yesterday'
  if (at >= start - 6 * 86_400_000) return 'Previous 7 days'
  return 'Older'
}

/** The time for today's chats, the date for the rest. */
function shortWhen(iso: string, now: Date): string {
  const at = new Date(iso)
  return groupOf(iso, now) === 'Today' ? SHORT_TIME.format(at) : SHORT_DATE.format(at)
}

export function ChatSwitcher({ botId, botName, room, isEmpty, onError }: {
  botId: string
  botName?: string
  room: Room
  /** The open chat has nothing from the user yet, so "New chat" has nothing to leave behind. */
  isEmpty: boolean
  onError(message: string): void
}) {
  const router = useRouter()
  const [chats, setChats] = useState<Room[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [renaming, setRenaming] = useState<Room | null>(null)
  const [name, setName] = useState('')
  const [deleting, setDeleting] = useState<Room[] | null>(null)
  const [busy, setBusy] = useState(false)

  // Read again when this chat gets its title.
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const rooms = await api.listRooms()
        if (alive) setChats(everyChat(botId, rooms.data))
      } catch (err) {
        if (isSignedOut(err)) goToLogin()
      }
    })()
    return () => { alive = false }
  }, [botId, room.id, room.name])

  const fail = (err: unknown, fallback: string) => {
    if (isSignedOut(err)) return goToLogin()
    onError(err instanceof ApiError ? err.message : fallback)
  }

  const current = chats.find((chat) => chat.id === room.id) ?? room
  const now = new Date()
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return chats.filter((chat) => needle === '' || chatTitle(chat).toLowerCase().includes(needle))
  }, [chats, query])

  const leaveSelect = () => { setSelecting(false); setPicked(new Set()) }
  const onOpenChange = (open: boolean) => {
    setIsOpen(open)
    if (!open) { setQuery(''); leaveSelect() }
  }
  const toggle = (id: string) => setPicked((now) => {
    const next = new Set(now)
    if (!next.delete(id)) next.add(id)
    return next
  })

  const start = async () => {
    setIsOpen(false)
    try {
      const created = await api.createRoom({ member_bot_ids: [botId] })
      announceBotRosterChanged()
      router.push(chatHref(botId, undefined, created.id))
    } catch (err) {
      fail(err, 'Could not start a new chat.')
    }
  }

  const open = (chat: Room) => {
    onOpenChange(false)
    if (chat.id !== room.id) router.push(chatHref(botId, undefined, chat.id))
  }

  const rename = async () => {
    const target = renaming
    setRenaming(null)
    if (target === null) return
    try {
      const saved = await api.renameRoom(target.id, name.trim())
      setChats((list) => list.map((chat) => (chat.id === saved.id ? saved : chat)))
    } catch (err) {
      fail(err, 'Could not rename this chat.')
    }
  }

  // One by one; the open chat going away leaves you in the most recent one left, or a new one.
  const remove = async () => {
    const targets = deleting ?? []
    setBusy(true)
    const gone = new Set<string>()
    const failed: string[] = []
    for (const chat of targets) {
      try {
        await api.deleteRoom(chat.id)
        gone.add(chat.id)
      } catch (err) {
        if (isSignedOut(err)) return goToLogin()
        failed.push(chatTitle(chat))
      }
    }
    setBusy(false)
    setDeleting(null)
    const left = chats.filter((chat) => !gone.has(chat.id))
    setChats(left)
    setPicked(new Set())
    if (gone.size > 0) announceBotRosterChanged()
    if (failed.length > 0) onError(`Could not delete: ${failed.join(', ')}.`)
    if (failed.length === 0) leaveSelect()
    if (gone.has(room.id)) {
      setIsOpen(false)
      try {
        const next = left[0] ?? await api.createRoom({ member_bot_ids: [botId] })
        router.push(chatHref(botId, undefined, next.id))
      } catch (err) {
        fail(err, 'Could not open another chat.')
      }
    }
  }

  const count = deleting?.length ?? 0
  const allPicked = shown.length > 0 && shown.every((chat) => picked.has(chat.id))

  const row = (chat: Room) => {
    const isCurrent = chat.id === room.id
    const title = chatTitle(chat)
    return (
      <ListItem
        key={chat.id}
        label={<Text maxLines={1}>{title}</Text>}
        isSelected={isCurrent}
        onClick={() => (selecting ? toggle(chat.id) : open(chat))}
        startContent={selecting ? (
          <CheckboxInput label={`Select ${title}`} isLabelHidden value={picked.has(chat.id)} onChange={() => toggle(chat.id)} />
        ) : chat.place === 'app' ? <Icon icon={SparklesIcon} size="sm" color="secondary" /> : undefined}
        endContent={
          <HStack gap={1} vAlign="center">
            {isCurrent && <Text type="supporting" color="secondary">Current</Text>}
            {!isCurrent && <Text type="supporting" color="secondary">{shortWhen(chat.updated_at, now)}</Text>}
            {!selecting && (
              <MoreMenu
                label={`Actions for ${title}`}
                size="sm"
                alignment="end"
                items={[
                  { label: 'Rename', onClick: () => { setName(chat.name ?? ''); setRenaming(chat) } },
                  { label: 'Delete', variant: 'destructive', onClick: () => setDeleting([chat]) },
                ]}
              />
            )}
          </HStack>
        }
      />
    )
  }

  const panel = (
    <VStack gap={2} xstyle={undefined}>
      <HStack gap={2} vAlign="center">
        {selecting ? (
          <>
            <StackItem size="fill"><Text weight="semibold">{picked.size} selected</Text></StackItem>
            <Button
              label={allPicked ? 'Clear all' : 'Select all'}
              variant="ghost"
              size="sm"
              onClick={() => setPicked(allPicked ? new Set() : new Set(shown.map((chat) => chat.id)))}
            />
            <Button label="Cancel" variant="ghost" size="sm" onClick={leaveSelect} />
          </>
        ) : (
          <>
            <StackItem size="fill"><Heading level={3}>{botName === undefined ? 'Chats' : `Chats with ${botName}`}</Heading></StackItem>
            <Button label="Select" variant="ghost" size="sm" isDisabled={chats.length === 0} onClick={() => setSelecting(true)} />
            <Button label="New chat" icon={<Icon icon={PlusIcon} size="sm" />} variant="primary" size="sm" isDisabled={isEmpty} onClick={() => void start()} />
          </>
        )}
      </HStack>
      <TextInput label="Search chats" isLabelHidden placeholder="Search chats" type="search" hasClear value={query} onChange={setQuery} />
      <VStack gap={1} xstyle={styles.scroll}>
        {shown.length === 0 && <Text color="secondary">No chats match</Text>}
        {GROUPS.map((group) => {
          const inGroup = shown.filter((chat) => groupOf(chat.updated_at, now) === group)
          if (inGroup.length === 0) return null
          return (
            <VStack key={group} gap={0.5} xstyle={undefined}>
              <Text type="supporting" color="secondary" weight="semibold">{group}</Text>
              <List>{inGroup.map(row)}</List>
            </VStack>
          )
        })}
      </VStack>
      {selecting && (
        <Button
          label={`Delete ${picked.size} ${picked.size === 1 ? 'chat' : 'chats'}`}
          variant="destructive"
          isDisabled={picked.size === 0}
          onClick={() => setDeleting(chats.filter((chat) => picked.has(chat.id)))}
        />
      )}
    </VStack>
  )

  return (
    <>
      <Popover
        label="Chats"
        width={360}
        padding={2}
        placement="below"
        alignment="start"
        isOpen={isOpen}
        onOpenChange={onOpenChange}
        content={panel}
      >
        <Button
          label={chatTitle(current).length > 28 ? `${chatTitle(current).slice(0, 27)}…` : chatTitle(current)}
          tooltip="Switch chat"
          variant="ghost"
          size="sm"
          endContent={<Icon icon={ChevronDownIcon} />}
        />
      </Popover>
      <FormDialog
        isOpen={renaming !== null}
        onClose={() => setRenaming(null)}
        title="Rename chat"
        action={{ label: 'Rename', isDisabled: name.trim() === '' }}
        onSubmit={(event) => { event.preventDefault(); if (name.trim() !== '') void rename() }}
      >
        <TextInput label="Name" value={name} onChange={setName} />
      </FormDialog>
      <FormDialog
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        isBusy={busy}
        title={count === 1 ? 'Delete this chat?' : `Delete ${count} chats?`}
        action={{ label: count === 1 ? 'Delete chat' : `Delete ${count} chats`, variant: 'destructive', isLoading: busy, isDisabled: busy, onClick: () => void remove() }}
      >
        <Text>
          {count === 1 ? 'Its messages are removed.' : 'Their messages are removed.'} This can&apos;t be undone. The bot and what it has learned stay.
        </Text>
      </FormDialog>
    </>
  )
}
