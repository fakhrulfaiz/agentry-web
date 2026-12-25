'use client'

/**
 * Settings → General, desktop app only: "Let my other computers connect". The switch puts this computer's API on its
 * Tailscale name; "Add a computer" makes a one-time code; the list shows the computers that paired and signs them out.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/api/client'
import { CopyButton } from '@/ui/shared/CopyButton'
import { desktopCall, useInDesktopApp } from '@/ui/shared/choose-folder'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

interface ShareState { on: boolean; tailscale: { state: string }; address?: string }
interface Device { id: string; name: string; createdAt: string; lastSeenAt: string | null }

const PROBLEM: Record<string, string> = {
  'not-installed': 'Tailscale is not installed on this computer.',
  stopped: 'Tailscale is not running.',
  'signed-out': 'Tailscale is not signed in.',
  'no-name': 'Turn on MagicDNS in Tailscale.',
  'https-off': 'Turn on HTTPS Certificates for your tailnet in the Tailscale admin console.',
  failed: 'Could not change sharing.',
}

export function SharePanel() {
  const inApp = useInDesktopApp()
  const [share, setShare] = useState<ShareState | null>(null)
  const [devices, setDevices] = useState<Device[]>([])
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const state = await desktopCall<ShareState>('share-state')
    if (state && 'tailscale' in state) setShare(state)
    else return // another place is shown: this row is about this computer
    setDevices(await api.listDevices().catch(() => []))
  }, [])
  useEffect(() => { if (inApp) void load() }, [inApp, load])
  if (!inApp || share === null) return null

  const blocked = share.tailscale.state === 'ok' ? undefined : PROBLEM[share.tailscale.state]

  async function toggle(on: boolean) {
    setBusy(true); setProblem(null)
    const result = await desktopCall<{ ok?: true; error?: string }>('share-set', on)
    if (result?.error) setProblem(PROBLEM[result.error] ?? PROBLEM['failed'] ?? null)
    await load()
    setBusy(false)
  }
  async function add() {
    setBusy(true); setProblem(null)
    const made = await api.createPairingCode().catch(() => null)
    setCode(made)
    if (made === null) setProblem('Could not make a code.')
    setBusy(false)
  }
  const until = code === null ? '' : new Date(code.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

  return (
    <VStack gap={3}>
      {(problem !== null || (share.on && blocked !== undefined)) && <Banner status="warning" title={problem ?? blocked ?? ''} />}
      <SettingList label="Other computers">
        <SettingRow
          title="Let my other computers connect"
          control={<Switch label="Let my other computers connect" isLabelHidden value={share.on} isDisabled={busy || (!share.on && blocked !== undefined)} onChange={(value) => void toggle(value)} />}
        >
          {!share.on && blocked !== undefined && <Text type="supporting" color="secondary">{blocked}</Text>}
          {share.on && share.address !== undefined && (
            <HStack gap={2} vAlign="center"><Text type="supporting" color="secondary">{share.address}</Text><CopyButton text={share.address} label="Copy address" /></HStack>
          )}
        </SettingRow>
        {share.on && (
          <SettingRow title="Add a computer" control={<Button label="Make a code" size="sm" isDisabled={busy} onClick={() => void add()} />}>
            {code !== null && (
              <VStack gap={1}>
                <HStack gap={2} vAlign="center"><Text weight="medium">{code.code}</Text><CopyButton text={code.code} label="Copy code" /></HStack>
                <Text type="supporting" color="secondary">Works once, until {until}</Text>
              </VStack>
            )}
          </SettingRow>
        )}
        {devices.map((device) => (
          <SettingRow
            key={device.id}
            title={device.name}
            control={<Button label="Sign out" size="sm" onClick={() => void api.deleteDevice(device.id).catch(() => setProblem(`Could not sign out ${device.name}.`)).then(load)} />}
          />
        ))}
      </SettingList>
    </VStack>
  )
}
