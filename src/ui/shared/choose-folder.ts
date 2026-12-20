/**
 * "Choose a folder" for "This computer" (the desktop app): the system's folder dialog (`window.agentryHost`, given only
 * to the local web server's pages by the shell), then an environment of the `host` provider on that folder, which the API
 * checks (a drive, the home folder, a system folder or Agentry's own data folder answer 422 with a reason). Choosing in
 * the dialog is the person's approval of a new folder. Generic: no bot imports.
 */
import { api, ApiError } from '@/api/client'
import type { SandboxEnvironment } from '@/api/types'

/** Menu value that asks for the dialog. */
export const CHOOSE_FOLDER = 'choose-folder:'

interface HostBridge { chooseFolder(): Promise<{ path?: string; canceled?: boolean; error?: string }> }

const bridge = (): HostBridge | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { agentryHost?: HostBridge }).agentryHost)

/** Whether this page runs inside the desktop app (it gives the page the folder dialog). */
export const inDesktopApp = (): boolean => bridge() !== undefined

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
