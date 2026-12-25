'use client'

/**
 * The Computer section of an agent's or bot's settings (desktop app, screen switch on): the apps the person allowed or
 * refused for this computer's screen, each with Remove, and the one switch for the real mouse and keyboard.
 * Generic: no bot imports.
 */
import { XMarkIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Avatar } from '@astryxdesign/core/Avatar'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from '@/api/client'
import type { ScreenApp, ScreenSystemInput } from '@/api/types'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

export function ScreenApps() {
  const [available, setAvailable] = useState(false)
  const [apps, setApps] = useState<ScreenApp[]>([])
  const [input, setInput] = useState<ScreenSystemInput | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const list = await api.listScreenApps()
      setAvailable(list.available)
      setApps(list.data)
      if (list.available) setInput(await api.getScreenSystemInput())
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load the computer settings.')
    }
  }, [])
  useEffect(() => { void load() }, [load])

  async function remove(id: string) {
    setRemoving(id)
    setError(null)
    try {
      await api.revokeScreenApp(id)
      await load()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not remove the app.')
    } finally {
      setRemoving(null)
    }
  }

  async function allowInput(allowed: boolean) {
    setError(null)
    try {
      setInput(await api.setScreenSystemInput(allowed))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not change the setting.')
    }
  }

  if (!available) return error ? <Text type="supporting" role="alert">{error}</Text> : null
  return (
    <>
      {apps.length > 0 && (
        <SettingList label="Apps">
          {apps.map((app) => (
            <SettingRow
              key={app.id}
              media={<Avatar src={app.icon ?? undefined} name={app.name} size={24} shape="rounded" tooltip={false} />}
              title={app.name}
              description={app.state === 'allowed' ? 'Allowed' : 'Refused'}
              control={<IconButton label="Remove" tooltip="Remove" icon={<Icon icon={XMarkIcon} size="sm" />} variant="ghost" size="sm" isLoading={removing === app.id} onClick={() => void remove(app.id)} />}
            />
          ))}
        </SettingList>
      )}
      {input && (
        <SettingList>
          <SettingRow
            title="Use the real mouse and keyboard"
            description="All bots and agents"
            control={<Switch label="Use the real mouse and keyboard" isLabelHidden value={input.allowed} isDisabled={!input.writable} onChange={(next) => void allowInput(next)} />}
          />
        </SettingList>
      )}
      {error && <Text type="supporting" role="alert">{error}</Text>}
    </>
  )
}
