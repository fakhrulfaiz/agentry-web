// The one sandbox service older versions of the app kept (address in settings.json, key in the secrets store). The API
// keeps the list of services now: this hands the saved one over once and then forgets it. `local` marks it as the one
// that holds the sandboxes made before.
export const SECRET_NAME = 'sandbox-key'

/**
 * @param {{ secrets: { get(n: string): string | undefined, delete(n: string): void }, settings: () => { sandboxUrl?: string | null },
 *   save(change: { sandboxUrl: null }): void, call(method: string, path: string, body?: object): Promise<{ status: number, body: any }> }} deps
 * @returns {Promise<'none' | 'done' | 'kept'>} `kept`: the API did not take it; it is tried again at the next start
 */
export async function handOverService({ secrets, settings, save, call }) {
  const address = settings().sandboxUrl
  const key = secrets.get(SECRET_NAME)
  if (!address || !key) return 'none'
  let answer
  try { answer = await call('POST', '/agents/sandbox-services', { name: 'Sandbox service', address, key, holds_old: true }) } catch { return 'kept' }
  // Already there: an earlier start got this far and was stopped before it could forget.
  if (answer.status !== 200 && answer.body?.error?.code !== 'sandbox_service_exists') return 'kept'
  save({ sandboxUrl: null })
  secrets.delete(SECRET_NAME)
  return 'done'
}
