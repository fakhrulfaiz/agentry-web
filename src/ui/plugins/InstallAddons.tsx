'use client'

/**
 * Add-ons the desktop app can install: it runs them in this computer's Docker and connects them (`desktop/addon-setup.mjs`).
 * Nothing shows outside the app. `useInstalls` also ends the program of one that is removed.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Link } from '@astryxdesign/core/Link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { desktopCall } from '@/ui/shared/choose-folder'
import { NameTile } from '@/ui/shared/NameTile'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

const STEPS = { docker: 'Looking for Docker…', download: 'Downloading…', start: 'Starting…', connect: 'Connecting…', done: '' } as const
interface Installable {
  id: string
  name: string
  /** Of the one in this computer's Docker. */
  address?: string
  /** This app brings another version than the one installed. */
  update?: boolean
  progress?: { step: keyof typeof STEPS; error?: string }
}
interface Installs { docker: 'found' | 'missing'; addons: Installable[] }

const ask = <T,>(action: 'state' | 'install' | 'remove' | 'token', id?: string) => desktopCall<T>('addon-setup', { action, id })
const isWorking = ({ progress }: Installable) => progress !== undefined && progress.step !== 'done' && progress.error === undefined

const POLL_MS = 1000

/** @param onDone - an add-on was installed or updated. */
export function useInstalls(onDone: () => void) {
  const [installs, setInstalls] = useState<Installs | null>(null)
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })
  const load = useCallback(async () => {
    const next = await ask<Installs>('state').catch(() => undefined)
    if (Array.isArray(next?.addons)) setInstalls(next)
  }, [])
  useEffect(() => { void load() }, [load])
  const working = installs?.addons.some(isWorking) === true
  useEffect(() => {
    if (!working) return
    const timer = setInterval(() => void load(), POLL_MS)
    return () => { clearInterval(timer); done.current() }
  }, [working, load])
  /** The installed add-on behind an address of Agentry's list. */
  const at = (address: string) => installs?.addons.find((one) => one.address === address)
  return {
    installs,
    at,
    install: async (id: string) => {
      setInstalls((now) => now && { ...now, addons: now.addons.map((one) => (one.id === id ? { ...one, progress: { step: 'docker' as const } } : one)) })
      await ask('install', id)
    },
    /** Ends the program behind an address, if this app installed it. */
    end: async (address: string) => {
      const one = at(address)
      if (one === undefined) return
      const answer = await ask<{ error?: string }>('remove', one.id)
      await load()
      if (answer?.error !== undefined) throw new Error(answer.error)
    },
    copyToken: async (address: string) => {
      const answer = await ask<{ token?: string }>('token', at(address)?.id)
      if (answer?.token === undefined) throw new Error('Could not read the sign-in token.')
      await navigator.clipboard.writeText(answer.token)
    },
  }
}

export function InstallAddons({ installs, connected, onInstall }: { installs: Installs | null; /** Addresses in Agentry's list. */ connected: string[]; onInstall(id: string): void }) {
  const offered = installs?.addons.filter((one) => one.address === undefined || !connected.includes(one.address) || one.update === true || isWorking(one)) ?? []
  if (offered.length === 0) return null
  const noDocker = installs?.docker === 'missing'
  return (
    <>
      {noDocker && <Banner status="warning" title="Installing an add-on needs Docker." description={<Link href="https://docs.docker.com/get-started/get-docker/" target="_blank" rel="noreferrer">Get Docker</Link>} />}
      <SettingList label="To install">
        {offered.map((one) => (
          <SettingRow
            key={one.id}
            media={<NameTile name={one.name} size={32} />}
            title={one.name}
            description={isWorking(one) ? STEPS[one.progress!.step] : 'Runs in Docker on this computer'}
            control={<Button label={one.update === true ? 'Update' : 'Install'} size="sm" variant="secondary" isDisabled={noDocker} isLoading={isWorking(one)} onClick={() => onInstall(one.id)} />}
          >
            {one.progress?.error !== undefined && <Banner status="error" title={one.progress.error} />}
          </SettingRow>
        ))}
      </SettingList>
    </>
  )
}
