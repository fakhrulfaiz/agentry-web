'use client'

/**
 * Settings → Notifications: where Agentry messages you first (this device, your other ones, each paired channel, with a
 * test message), what it
 * messages you about (one switch per kind), and quiet hours. Each change saves at once.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TimeInput } from '@astryxdesign/core/TimeInput'
import { VStack } from '@astryxdesign/core/VStack'
import type { ISOTimeString } from '@astryxdesign/core/utils'
import { TrashIcon } from '@heroicons/react/24/outline'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { NotificationKind, NotificationSettings, NotificationSettingsPatch } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { pushAbility, thisDevice, turnOffPush, turnOnPush, type PushAbility } from '@/push/browser'
import { browserTimeZone } from '@/schedule/form'
import { ago } from '@/ui/sandboxes/overview'
import { useInDesktopApp } from '@/ui/shared/choose-folder'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { useCachedState } from '@/ui/page-cache'

const KINDS: Array<{ kind: NotificationKind; title: string; description: string }> = [
  { kind: 'needs_you', title: 'Needs you', description: 'Something is waiting for your answer: an approval, a question, a sign-in.' },
  { kind: 'problems', title: 'Problems', description: 'A turn failed or stalled, a schedule failed, or a limit was reached.' },
  { kind: 'schedule_done', title: 'Scheduled runs you mark', description: 'A scheduled task you marked "Tell me when it\'s done" has finished.' },
  { kind: 'usage', title: 'Usage warnings', description: 'You are close to a spending limit.' },
  { kind: 'finished', title: 'Answers that took a while', description: 'An answer that took a minute or longer is ready. Only on your devices.' },
  { kind: 'workflow', title: 'Workflows', description: 'A workflow reached a Notify step.' },
]

/** What stands in the way, and what to do. */
const CANNOT: Partial<Record<PushAbility, string>> = {
  install: 'Add Agentry to your Home Screen first (Share, Add to Home Screen), then open it from there.',
  insecure: 'Needs an https address.',
  blocked: 'Blocked. Allow notifications for this site in the browser\'s settings.',
}

const DEFAULT_QUIET = { start: '22:00', end: '07:00' }

export function NotificationsPage({ onOpenChannels }: { onOpenChannels(): void }) {
  const [settings, setSettings] = useCachedState<NotificationSettings>('settings.notifications')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const [tested, setTested] = useState<string | null>(null)
  const inApp = useInDesktopApp()
  // What this browser can do and which of the devices it is; unknown until the page runs.
  const [here, setHere] = useState<{ ability: PushAbility; id: string | null } | null>(null)
  useEffect(() => { void thisDevice().then((id) => setHere({ ability: pushAbility(), id })) }, [])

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

  async function change(work: () => Promise<NotificationSettings | undefined>) {
    setBusy(true)
    setError(null)
    try {
      const next = await work()
      if (next !== undefined) setSettings(next)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof Error ? err.message : 'Could not save. Try again.')
    } finally {
      setHere({ ability: pushAbility(), id: await thisDevice() })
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
  const devices = settings?.devices ?? []
  const pushKey = settings?.push_key
  // Not in the desktop app: it has no push service. Not with an API that cannot send to a browser.
  const canHere = !inApp && pushKey !== undefined && here !== null && here.ability !== 'no'
  const isOnHere = here?.id != null && devices.some((device) => device.id === here.id)
  const others = devices.filter((device) => device.id !== here?.id)
  const places = (settings?.destinations.length ?? 0) + devices.length
  const editQuiet = (patch: Partial<{ start: string; end: string }>) => {
    const base = quiet ?? { ...DEFAULT_QUIET, tz: browserTimeZone() }
    void save({ quiet_hours: { start: base.start, end: base.end, tz: base.tz, ...patch } })
  }

  return (
    <VStack gap={6} padding={4} width="100%" maxWidth={720}>
      <VStack gap={1}>
        <Heading level={2}>Notifications</Heading>
      </VStack>
      {error !== null && <Banner status="error" title={error} isDismissable onDismiss={() => setError(null)} />}
      {settings === null ? (
        error === null && <Spinner size="sm" label="Loading notifications…" />
      ) : (
        <>
          <VStack gap={2}>
            <Heading level={3}>Where</Heading>
            {places === 0 && !canHere ? (
              <HStack gap={3} vAlign="center" wrap="wrap">
                <Text type="supporting" color="secondary">Pair Telegram in Channels to get messages.</Text>
                <Button label="Open Channels" size="sm" variant="secondary" onClick={onOpenChannels} />
              </HStack>
            ) : (
              <>
                <SettingList label="Where to send messages">
                  {canHere && (
                    <SettingRow
                      title="This device"
                      description={CANNOT[here.ability]}
                      control={here.ability === 'yes' ? (
                        <Switch label="Show notifications on this device" isLabelHidden value={isOnHere} isDisabled={busy} onChange={(on) => void change(() => (on ? turnOnPush(pushKey) : turnOffPush()))} />
                      ) : undefined}
                    />
                  )}
                  {others.map((device) => (
                    <SettingRow
                      key={device.id}
                      title={device.name}
                      description={`Added ${ago(device.added_at)}`}
                      control={<IconButton label={`Remove ${device.name}`} tooltip="Remove" icon={<Icon icon={TrashIcon} size="sm" />} size="sm" variant="ghost" isDisabled={busy} onClick={() => void change(() => api.removeNotificationDevice(device.id))} />}
                    />
                  ))}
                  {settings.destinations.map((place) => (
                    <SettingRow
                      key={place.binding_id}
                      title={place.label}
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
                {settings.buttons !== undefined && (canHere || devices.length > 0) && (
                  <SettingList label="Notifications on devices">
                    <SettingRow
                      title="Buttons in notifications"
                      control={<Switch label="Buttons in notifications" isLabelHidden value={settings.buttons} isDisabled={busy} onChange={(value) => void save({ buttons: value })} />}
                    />
                  </SettingList>
                )}
                {places > 0 && <HStack gap={3} vAlign="center" wrap="wrap">
                  <Button label="Send a test" size="sm" variant="secondary" isLoading={testing} onClick={() => void sendTest()} />
                  {tested !== null && <Text type="supporting" color="secondary" role="status">{tested}</Text>}
                </HStack>}
              </>
            )}
          </VStack>

          <VStack gap={2}>
            <Heading level={3}>What</Heading>
            <SettingList label="What to message about">
              {KINDS.filter(({ kind }) => settings.kinds[kind] !== undefined).map(({ kind, title, description }) => (
                <SettingRow
                  key={kind}
                  title={title}
                  description={description}
                  control={<Switch label={title} isLabelHidden value={settings.kinds[kind] === true} isDisabled={busy} onChange={(value) => void save({ kinds: { [kind]: value } })} />}
                />
              ))}
            </SettingList>
          </VStack>

          <VStack gap={2}>
            <Heading level={3}>Quiet hours</Heading>
            <SettingList label="Quiet hours">
              <SettingRow
                title="Hold messages at night"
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
