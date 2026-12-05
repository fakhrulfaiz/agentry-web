'use client'

/**
 * Settings → Notifications: where Agentry messages you first (each paired channel, with a test message), what it
 * messages you about (four switches), and quiet hours. Each change saves at once.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TimeInput } from '@astryxdesign/core/TimeInput'
import { VStack } from '@astryxdesign/core/VStack'
import type { ISOTimeString } from '@astryxdesign/core/utils'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { NotificationKind, NotificationSettings, NotificationSettingsPatch } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { browserTimeZone } from '@/schedule/form'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

const KINDS: Array<{ kind: NotificationKind; title: string; description: string }> = [
  { kind: 'needs_you', title: 'Needs you', description: 'Something is waiting for your answer: an approval, a question, a sign-in.' },
  { kind: 'problems', title: 'Problems', description: 'A turn failed or stalled, a schedule failed, or a limit was reached.' },
  { kind: 'schedule_done', title: 'Scheduled runs you mark', description: 'A scheduled task you marked "Tell me when it\'s done" has finished.' },
  { kind: 'usage', title: 'Usage warnings', description: 'You are close to a spending limit.' },
]

const DEFAULT_QUIET = { start: '22:00', end: '07:00' }

export function NotificationsPage({ onOpenChannels }: { onOpenChannels(): void }) {
  const [settings, setSettings] = useState<NotificationSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const [tested, setTested] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    api.getNotifications().then(
      (next) => { if (live) setSettings(next) },
      (err: unknown) => {
        if (isSignedOut(err)) return goToLogin()
        if (live) setError(err instanceof ApiError ? err.message : 'Could not load notifications.')
      },
    )
    return () => { live = false }
  }, [])

  async function save(patch: NotificationSettingsPatch) {
    setBusy(true)
    setError(null)
    try {
      setSettings(await api.saveNotifications(patch))
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not save. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function sendTest() {
    setTesting(true)
    setTested(null)
    setError(null)
    try {
      const { sent } = await api.sendTestNotification()
      setTested(sent === 0 ? 'Nothing was sent. Turn on a destination first.' : sent === 1 ? 'Sent to 1 place. Check your messages.' : `Sent to ${String(sent)} places. Check your messages.`)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not send the test.')
    } finally {
      setTesting(false)
    }
  }

  const quiet = settings?.quiet_hours ?? null
  const editQuiet = (patch: Partial<{ start: string; end: string }>) => {
    const base = quiet ?? { ...DEFAULT_QUIET, tz: browserTimeZone() }
    void save({ quiet_hours: { start: base.start, end: base.end, tz: base.tz, ...patch } })
  }

  return (
    <VStack gap={6} padding={4} width="100%" maxWidth={720}>
      <VStack gap={1}>
        <Heading level={2}>Notifications</Heading>
        <Text type="supporting" color="secondary">Agentry can message you first, so you do not have to watch the screen. Messages carry no secrets or file contents.</Text>
      </VStack>
      {error !== null && <Banner status="error" title={error} isDismissable onDismiss={() => setError(null)} />}
      {settings === null ? (
        error === null && <Spinner size="sm" label="Loading notifications…" />
      ) : (
        <>
          <VStack gap={2}>
            <Heading level={3}>Where</Heading>
            {settings.destinations.length === 0 ? (
              <HStack gap={3} vAlign="center" wrap="wrap">
                <Text type="supporting" color="secondary">Pair Telegram in Channels to get messages.</Text>
                <Button label="Open Channels" size="sm" variant="secondary" onClick={onOpenChannels} />
              </HStack>
            ) : (
              <>
                <SettingList label="Where to send messages">
                  {settings.destinations.map((place) => (
                    <SettingRow
                      key={place.binding_id}
                      title={place.label}
                      description={place.provider}
                      control={
                        <Switch
                          label={`Send messages to ${place.label}`}
                          isLabelHidden
                          value={place.enabled}
                          isDisabled={busy}
                          onChange={(value) => void save({ destinations: [{ binding_id: place.binding_id, enabled: value }] })}
                        />
                      }
                    />
                  ))}
                </SettingList>
                <HStack gap={3} vAlign="center" wrap="wrap">
                  <Button label="Send a test" size="sm" variant="secondary" isLoading={testing} onClick={() => void sendTest()} />
                  {tested !== null && <Text type="supporting" color="secondary" role="status">{tested}</Text>}
                </HStack>
              </>
            )}
          </VStack>

          <VStack gap={2}>
            <Heading level={3}>What</Heading>
            <SettingList label="What to message about">
              {KINDS.map(({ kind, title, description }) => (
                <SettingRow
                  key={kind}
                  title={title}
                  description={description}
                  control={<Switch label={title} isLabelHidden value={settings.kinds[kind]} isDisabled={busy} onChange={(value) => void save({ kinds: { [kind]: value } })} />}
                />
              ))}
            </SettingList>
          </VStack>

          <VStack gap={2}>
            <Heading level={3}>Quiet hours</Heading>
            <SettingList label="Quiet hours">
              <SettingRow
                title="Hold messages at night"
                description={quiet === null ? 'Off. Messages are sent as they happen.' : `Messages wait and arrive as one summary when it ends (${quiet.tz}). Approvals waiting still show then.`}
                control={<Switch label="Quiet hours" isLabelHidden value={quiet !== null} isDisabled={busy} onChange={(value) => void save({ quiet_hours: value ? { ...DEFAULT_QUIET, tz: browserTimeZone() } : null })} />}
              >
                {quiet !== null && (
                  <HStack gap={3} wrap="wrap">
                    <TimeInput label="From" size="sm" value={quiet.start as ISOTimeString} isDisabled={busy} onChange={(value) => { if (value) editQuiet({ start: value.slice(0, 5) }) }} />
                    <TimeInput label="Until" size="sm" value={quiet.end as ISOTimeString} isDisabled={busy} onChange={(value) => { if (value) editQuiet({ end: value.slice(0, 5) }) }} />
                  </HStack>
                )}
              </SettingRow>
            </SettingList>
          </VStack>
        </>
      )}
    </VStack>
  )
}
