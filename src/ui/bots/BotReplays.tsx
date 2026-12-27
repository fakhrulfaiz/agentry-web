'use client'

/** A bot's replays (Bot details): each recorded turn on its computer, with Watch and Delete. */
import { PlayIcon, TrashIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Banner } from '@astryxdesign/core/Banner'
import { HStack } from '@astryxdesign/core/HStack'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Bot, BotReplay } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { clockText } from '@/preview/replay'
import { FormDialog } from '@/ui/shared/FormDialog'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { botPanel } from './panel-store'

const when = (seconds: number) => new Date(seconds * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function BotReplays({ bot }: { bot: Bot }) {
  const [replays, setReplays] = useState<BotReplay[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState<BotReplay | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const list = await api.listBotReplays(bot.id)
      setReplays([...list.data].sort((a, b) => b.started_at - a.started_at))
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load replays.')
    }
  }, [bot.id])
  useEffect(() => { void load() }, [load])

  async function remove() {
    if (asking === null) return
    setBusy(true)
    setError(null)
    try {
      await api.deleteReplay(bot.id, asking.id)
      setReplays((rows) => rows?.filter((row) => row.id !== asking.id) ?? null)
      setAsking(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not delete the replay.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <VStack gap={3}>
      {error !== null && <Banner status="error" title={error} isDismissable onDismiss={() => setError(null)} />}
      {replays === null ? (
        error === null && <Spinner size="sm" label="Loading replays…" />
      ) : replays.length === 0 ? (
        <Text type="supporting" color="secondary">No replays yet. One is recorded when {bot.name} uses its screen.</Text>
      ) : (
        <SettingList label="Replays">
          {replays.map((replay) => (
            <SettingRow
              key={replay.id}
              title={replay.title}
              description={`${when(replay.started_at)} · ${clockText(replay.duration_seconds)} · ${String(replay.steps_count)} steps`}
              control={
                <HStack gap={1}>
                  <IconButton label="Watch" tooltip="Watch" icon={<Icon icon={PlayIcon} size="sm" />} size="sm" variant="ghost" onClick={() => botPanel.openReplay({ botId: bot.id, botName: bot.name, replay })} />
                  <IconButton label="Delete" tooltip="Delete" icon={<Icon icon={TrashIcon} size="sm" />} size="sm" variant="ghost" onClick={() => setAsking(replay)} />
                </HStack>
              }
            />
          ))}
        </SettingList>
      )}
      <FormDialog
        isOpen={asking !== null}
        onClose={() => setAsking(null)}
        title="Delete this replay?"
        subtitle={asking?.title}
        isBusy={busy}
        action={{ label: 'Delete', variant: 'destructive', isLoading: busy }}
        onSubmit={(event) => { event.preventDefault(); void remove() }}
      >
        <Text>The recording and its steps are deleted. This cannot be undone.</Text>
      </FormDialog>
    </VStack>
  )
}
