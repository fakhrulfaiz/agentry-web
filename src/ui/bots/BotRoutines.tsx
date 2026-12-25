'use client'

/**
 * The proactive routines of one bot. Routines are ordinary schedules whose session carries the bot
 * id; the API posts each non-empty result into the room instead of leaving it in a private chat.
 */
import { PauseIcon, PlayIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { AgentSchedule } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

/** @param botId - id of the bot whose schedule sessions should be listed. */
export function BotRoutines({ botId }: { botId: string }) {
  const [tasks, setTasks] = useState<AgentSchedule[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      // Schedules created from a bot's own chat use that chat's session id;
      // room schedules have their own bot-tagged session. Include both.
      const sessions = await api.listSessions({ metadata: { bot_id: botId }, limit: 100 })
      const ids = new Set(sessions.data.map(session => session.id))
      if (ids.size === 0) {
        setTasks([])
        return
      }
      const all = await api.listSchedules()
      setTasks(all.data.filter(task => ids.has(task.session_id)))
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load the bot routines.')
    }
  }, [botId])

  useEffect(() => {
    void load()
  }, [load])

  const act = async (task: AgentSchedule, run: () => Promise<AgentSchedule>) => {
    setBusy(task.id)
    setError(null)
    try {
      const next = await run()
      setTasks(previous => previous?.map(row => row.id === next.id ? next : row) ?? null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not update the routine.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <SettingList label="Routines">
      {error !== null && <SettingRow title={error} />}
      {tasks === null && <SettingRow title="Loading routines…" />}
      {tasks !== null && tasks.length === 0 && <SettingRow title="No routines yet." />}
      {tasks?.map(task => (
        <SettingRow
          key={task.id}
          title={task.title}
          description={task.next_run_at === null ? `${task.status} · no next run` : new Date(task.next_run_at).toLocaleString()}
          control={
            <HStack gap={2}>
              <IconButton
                label={task.status === 'active' ? 'Pause' : 'Resume'} tooltip={task.status === 'active' ? 'Pause' : 'Resume'} icon={<Icon icon={task.status === 'active' ? PauseIcon : PlayIcon} size="sm" />}
                size="sm"
                variant="ghost"
                isLoading={busy === task.id}
                isDisabled={busy !== null}
                onClick={() => void act(task, () => task.status === 'active' ? api.pauseSchedule(task.id) : api.resumeSchedule(task.id))}
              />
              <Button
                label="Run now"
                size="sm"
                variant="secondary"
                isLoading={busy === task.id}
                isDisabled={busy !== null}
                onClick={() => void act(task, () => api.runSchedule(task.id))}
              />
            </HStack>
          }
        />
      ))}
    </SettingList>
  )
}
