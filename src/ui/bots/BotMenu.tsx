'use client'

/** The three-dot menu of one bot, shared by the sidebar row and the Bots page card. */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { MoreMenu } from '@astryxdesign/core/MoreMenu'
import type { DropdownMenuOption } from '@astryxdesign/core/DropdownMenu'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Bot, BotDepartment } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { announceBotRosterChanged } from './bot-roster-events'
import { botPanel } from './panel-store'
import { chatHref } from './room-navigation'

export function BotMenu({ bot, departments, onError }: {
  bot: Bot
  departments: readonly BotDepartment[]
  onError?(message: string): void
}) {
  const router = useRouter()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const change = async (patch: Parameters<typeof api.updateBot>[1]) => {
    try {
      await api.updateBot(bot.id, patch)
      announceBotRosterChanged()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      onError?.(err instanceof ApiError ? err.message : 'Could not change this bot.')
    }
  }
  const items: DropdownMenuOption[] = [
    { label: 'Open chat', onClick: () => router.push(chatHref(bot.id)) },
    { label: 'Edit details', onClick: () => { botPanel.open('details'); router.push(chatHref(bot.id)) } },
    ...(bot.crowned === true ? [] : [{
      label: 'Move to department',
      items: [
        { label: 'No department', onClick: () => void change({ department_id: null }) },
        ...departments.map((row) => ({ label: row.name, onClick: () => void change({ department_id: row.id }) })),
      ],
    } as DropdownMenuOption]),
    { label: bot.presence === 'paused' ? 'Resume' : 'Pause', onClick: () => void change({ presence: bot.presence === 'paused' ? 'available' : 'paused' }) },
    ...(bot.crowned === true ? [] : [{ label: 'Delete', onClick: () => setConfirmDelete(true) } as DropdownMenuOption]),
  ]
  const remove = async () => {
    setConfirmDelete(false)
    try {
      await api.deleteBot(bot.id)
      announceBotRosterChanged()
      if (window.location.pathname === chatHref(bot.id)) router.push('/bots')
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      onError?.(err instanceof ApiError ? err.message : 'Could not delete this bot.')
    }
  }
  return (
    <>
      <MoreMenu label={`Actions for ${bot.name}`} size="sm" alignment="end" items={items} />
      <AlertDialog
        isOpen={confirmDelete}
        onOpenChange={(open) => !open && setConfirmDelete(false)}
        title={`Delete ${bot.name}?`}
        description="The bot and its contact settings will be removed. Existing conversations remain in your history."
        actionLabel="Delete bot"
        onAction={() => void remove()}
        cancelLabel="Cancel"
      />
    </>
  )
}
