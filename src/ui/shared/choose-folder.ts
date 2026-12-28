/**
 * "Choose a folder" for "This computer" (the desktop app): the system's folder dialog (`window.agentryHost`, given only
 * to the local web server's pages by the shell), then an environment of the `host` provider on that folder, which the API
 * checks (a drive, the home folder, a system folder or Agentry's own data folder answer 422 with a reason). Choosing in
 * the dialog is the person's approval of a new folder. Generic: no bot imports.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { api, ApiError } from '@/api/client'
import type { SandboxEnvironment } from '@/api/types'

/** Menu value that asks for the dialog. */
export const CHOOSE_FOLDER = 'choose-folder:'

interface HostBridge { chooseFolder(): Promise<{ path?: string; canceled?: boolean; error?: string }>; action?(name: DesktopAction): Promise<unknown>; call?(name: string, arg?: unknown): Promise<unknown> }

const bridge = (): HostBridge | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { agentryHost?: HostBridge }).agentryHost)

/** Whether this page runs inside the desktop app (it gives the page the folder dialog). */
export const inDesktopApp = (): boolean => bridge() !== undefined

const never = () => () => {}
/** The same for rendering: the server does not know the app, so the first paint says no and the page follows at once (no mismatch). */
export const useInDesktopApp = (): boolean => useSyncExternalStore(never, inDesktopApp, () => false)

/** Whether the page shows the Agentry of the computer it runs on: in the desktop app, and not one of its servers. */
export function useOnThisComputer(): boolean {
  const inApp = useInDesktopApp()
  const [isElsewhere, setIsElsewhere] = useState(false)
  useEffect(() => {
    if (!inApp) return
    let live = true
    desktopCall<{ id: string; active?: boolean }[]>('places').then((places) => {
      const active = Array.isArray(places) ? places.find((place) => place.active) : undefined
      if (live) setIsElsewhere(active !== undefined && active.id !== 'local')
    }, () => undefined)
    return () => { live = false }
  }, [inApp])
  return inApp && !isElsewhere
}

/** What the desktop app can open for the web app's Settings: its servers window, the model key page, the workspace folder. */
export type DesktopAction = 'servers' | 'model-key' | 'workspace-folder' | 'share-windows' | 'share-old-versions'

/** Asks the desktop app to open one of its own windows (a no-op outside the app). */
export function desktopAction(name: DesktopAction): void { void bridge()?.action?.(name) }

/** Asks the desktop app for something that answers with data (the sharing switch); `undefined` outside the app. */
export async function desktopCall<T>(name: string, arg?: unknown): Promise<T | undefined> { return (await bridge()?.call?.(name, arg)) as T | undefined }

/** The folder chats use by themselves where the API can work in folders. */
export const DEFAULT_FOLDER = 'env_this_computer'

/** Folders are the desktop app's: a browser does not say which machine it reaches, so there they are left out. */
export const pickable = <T extends Pick<SandboxEnvironment, 'provider'>>(environments: readonly T[]): T[] => environments.filter((environment) => environment.provider !== 'host' || inDesktopApp())

/** Whether "Choose a folder" is offered: the shell has the dialog and the API lists "This computer" (its `host` provider). */
export function chooseFolderOffered(environments: readonly Pick<SandboxEnvironment, 'provider'>[] | null | undefined): boolean {
  return bridge() !== undefined && (environments ?? []).some((environment) => environment.provider === 'host')
}

export type ChosenFolder = { environment: SandboxEnvironment } | { canceled: true } | { error: string }

/** Opens the dialog and makes the environment for the folder. Never throws: a refusal is `{ error }` in words. */
export async function chooseFolder(): Promise<ChosenFolder> {
  const host = bridge()
  if (host === undefined) return { error: 'The folder dialog is not available here.' }
  let answer
  try {
    answer = await host.chooseFolder()
  } catch {
    return { error: 'The folder dialog did not open.' }
  }
  if (answer.canceled === true) return { canceled: true }
  if (typeof answer.path !== 'string' || answer.path === '') return { error: 'The folder dialog did not answer.' }
  try {
    return { environment: await api.createHostEnvironment(answer.path) }
  } catch (error) {
    return { error: error instanceof ApiError ? error.message : 'Something went wrong. Try again.' }
  }
}

/** The entry a menu of environments adds for the dialog. */
export const chooseFolderEntry = { id: CHOOSE_FOLDER, name: 'Choose a folder…' }
