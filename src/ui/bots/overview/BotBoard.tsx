'use client'

/** The Overview as a board: bots, what they worked on today, and what came out of it, joined by lines. */
import { Icon } from '@astryxdesign/core/Icon'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState } from 'react'
import { api } from '@/api/client'
import type { Problem, Room } from '@/api/types'
import { BotAvatar, botMascotOf } from '@/ui/bots/BotAvatar'
import { WithStatusMark } from '@/ui/bots/BotStatusMark'
import type { BotRow } from '@/ui/bots/bot-rows'
import { relativeTime } from '@/ui/bots/room-time'
import type { useBotRoster } from '@/ui/bots/use-bot-roster'
import { officeKind } from '@/ui/preview/ChangesPanel'
import { LinkedColumns, type LinkedItem } from '@/ui/shared/LinkedColumns'
import { StateWord } from './ActiveBotCard'
import { boardRooms, botBoard, type BoardChat, type BoardFile } from './bot-board'

const REFRESH_MS = 30_000
/** Chats whose files are read; older ones of a very busy day show without. */
const CHATS_READ = 24

const styles = stylex.create({ words: { flexGrow: 1, minInlineSize: 0 }, failed: { color: colorVars['--color-text-error'] } })

interface Made { files: Record<string, BoardFile[]>; roomBySession: Record<string, string> }

/** The files of the chats, by room. Read again when the chats change and every 30 s while the tab is visible. */
function useMade(rooms: readonly Room[]): Made {
  const [made, setMade] = useState<Made>({ files: {}, roomBySession: {} })
  const latest = useRef(rooms)
  latest.current = rooms
  const key = rooms.map((room) => `${room.id}:${room.busy}`).join(',')
  useEffect(() => {
    let live = true
    const read = async () => {
      if (document.visibilityState !== 'visible') return
      const next: Made = { files: {}, roomBySession: {} }
      await Promise.all(latest.current.slice(0, CHATS_READ).map(async (room) => {
        const sessions = await api.listSessions({ metadata: { room_id: room.id }, limit: 20 })
        for (const session of sessions.data) next.roomBySession[session.id] = room.id
        const lists = await Promise.all(sessions.data.map((session) => api.listSessionArtifacts(session.id)))
        next.files[room.id] = lists.flatMap((list) => list.data)
          .map((file) => ({ path: file.path, name: file.path.split('/').at(-1) ?? file.path, atMs: Date.parse(file.last_modified ?? '') }))
          .sort((a, b) => b.atMs - a.atMs)
      }).map((one) => one.catch(() => undefined)))
      if (live) setMade(next)
    }
    void read()
    const timer = window.setInterval(() => void read(), REFRESH_MS)
    return () => { live = false; window.clearInterval(timer) }
  }, [key])
  return made
}

function Words({ title, children }: { title: string; children: React.ReactNode }) {
  return <VStack gap={0} xstyle={styles.words}><Text weight="medium" maxLines={1}>{title}</Text>{children}</VStack>
}

export function BotBoard({ rows, roster, problems }: { rows: readonly BotRow[]; roster: ReturnType<typeof useBotRoster>; problems: readonly Problem[] }) {
  const now = new Date()
  const made = useMade(boardRooms(roster.rooms, roster.statusByRoomId, roster.lastAtByRoomId, now))
  const board = botBoard({
    bots: rows.map((row) => row.bot),
    rooms: roster.rooms,
    statusByRoomId: roster.statusByRoomId,
    lastAtByRoomId: roster.lastAtByRoomId,
    filesByRoomId: made.files,
    failedRoomIds: new Set(problems.flatMap((problem) => (problem.session_id === null ? [] : made.roomBySession[problem.session_id] ?? []))),
    now,
  })
  const statusOf = new Map(rows.map((row) => [row.bot.id, row.status]))
  const ago = (ms: number) => (Number.isFinite(ms) ? relativeTime(new Date(ms).toISOString(), now) : '')
  const chatItem = (chat: BoardChat): LinkedItem => ({
    id: chat.id,
    label: `${chat.title}, ${chat.status}`,
    href: chat.href,
    tone: chat.tone,
    content: <Words title={chat.title}>{chat.status === 'failed' ? <Text type="supporting" weight="medium" xstyle={styles.failed}>Failed</Text> : chat.tone === 'quiet' ? <Text type="supporting" color="secondary">{ago(chat.atMs)}</Text> : <StateWord status={chat.status} weight="medium" />}</Words>,
    children: [
      ...chat.results.map((file): LinkedItem => ({
        id: `${chat.id}/${file.path}`,
        label: file.name,
        href: chat.href,
        content: <><Icon icon={officeKind(file.name).icon} size="sm" color="secondary" /><Words title={file.name}><Text type="supporting" color="secondary">{ago(file.atMs)}</Text></Words></>,
      })),
      ...(chat.more === 0 ? [] : [{ id: `${chat.id}/more`, label: `${chat.more} more files`, href: '/bots/files', content: <Text color="secondary">{`${chat.more} more`}</Text> }]),
    ],
  })
  return (
    <LinkedColumns
      titles={['Bots', 'Today', 'Results']}
      label="Bots, what they worked on today, and what they made"
      roots={board.map(({ bot, chats }): LinkedItem => ({
        id: bot.id,
        label: bot.name,
        href: `/bots/${encodeURIComponent(bot.id)}`,
        content: <><WithStatusMark status={statusOf.get(bot.id) ?? 'available'}><BotAvatar {...botMascotOf(bot)} size="sm" label={bot.name} /></WithStatusMark><Words title={bot.name}><StateWord status={statusOf.get(bot.id) ?? 'available'} weight="medium" /></Words></>,
        children: chats.map(chatItem),
      }))}
    />
  )
}
