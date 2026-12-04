'use client'

/** The header menu of one bot's chats: start, reopen, rename or delete one. */
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { DropdownMenu, type DropdownMenuOption } from '@astryxdesign/core/DropdownMenu'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Room } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'
import { announceBotRosterChanged } from './bot-roster-events'
import { botChats, chatHref } from './room-navigation'

export function ChatSwitcher({ botId, room, isEmpty, onError }: {
  botId: string
  room: Room
  /** The open chat has nothing from the user yet, so "New chat" has nothing to leave behind. */
  isEmpty: boolean
  onError(message: string): void
}) {
  const router = useRouter()
  const [chats, setChats] = useState<Room[]>([])

  // Read again when this chat gets its title.
  const [dialog, setDialog] = useState<'rename' | 'delete' | null>(null)
  const [name, setName] = useState('')

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const rooms = await api.listRooms()
        if (alive) setChats(botChats(botId, rooms.data))
      } catch (err) {
        if (isSignedOut(err)) goToLogin()
      }
    })()
    return () => { alive = false }
  }, [botId, room.id, room.name])

  const start = async () => {
    try {
      const created = await api.createRoom({ member_bot_ids: [botId] })
      announceBotRosterChanged()
      router.push(chatHref(botId, undefined, created.id))
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      onError('Could not start a new chat.')
    }
  }

  const fail = (err: unknown, fallback: string) => {
    if (isSignedOut(err)) return goToLogin()
    onError(err instanceof ApiError ? err.message : fallback)
  }

  const rename = async () => {
    setDialog(null)
    try {
      const saved = await api.renameRoom(room.id, name.trim())
      setChats((current) => current.map((chat) => (chat.id === saved.id ? saved : chat)))
    } catch (err) {
      fail(err, 'Could not rename this chat.')
    }
  }

  // Always leaves you in a chat: the next most recent one, or a new one.
  const remove = async () => {
    setDialog(null)
    try {
      await api.deleteRoom(room.id)
      const next = chats.find((chat) => chat.id !== room.id) ?? await api.createRoom({ member_bot_ids: [botId] })
      announceBotRosterChanged()
      router.push(chatHref(botId, undefined, next.id))
    } catch (err) {
      fail(err, 'Could not delete this chat.')
    }
  }

  const current = chats.find((chat) => chat.id === room.id) ?? room

  const items: DropdownMenuOption[] = [
    { label: 'New chat', isDisabled: isEmpty, onClick: () => void start() },
    { label: 'Rename chat', onClick: () => { setName(current.name ?? ''); setDialog('rename') } },
    { label: 'Delete chat', onClick: () => setDialog('delete') },
    ...chats.map((chat) => ({
      label: `${chat.id === room.id ? '✓ ' : ''}${chat.name ?? `Chat · ${new Date(chat.created_at).toLocaleDateString()}`}`,
      onClick: () => router.push(chatHref(botId, undefined, chat.id)),
    })),
  ]

  return (
    <>
      <DropdownMenu button={{ label: 'Chats', variant: 'ghost', size: 'sm' }} items={items} menuMaxHeight={360} />
      <FormDialog
        isOpen={dialog === 'rename'}
        onClose={() => setDialog(null)}
        title="Rename chat"
        action={{ label: 'Rename', isDisabled: name.trim() === '' }}
        onSubmit={(event) => { event.preventDefault(); if (name.trim() !== '') void rename() }}
      >
        <TextInput label="Name" value={name} onChange={setName} />
      </FormDialog>
      <FormDialog
        isOpen={dialog === 'delete'}
        onClose={() => setDialog(null)}
        title="Delete this chat?"
        action={{ label: 'Delete chat', variant: 'destructive', onClick: () => void remove() }}
      >
        <Text>Its messages are removed for good. The bot and what it has learned stay.</Text>
      </FormDialog>
    </>
  )
}
