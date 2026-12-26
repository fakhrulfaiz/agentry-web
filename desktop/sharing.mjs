// "Let my other computers connect": the local API answers on this computer's Tailscale name (`tailscale serve`) and trusts
// that name as a Host. Off by default; the choice is kept in settings and restored on the next start. Only this computer's
// tailnet can reach it, and every other computer still needs its own key (the API's paired computers).
import { probeTailscale, serveApi } from './tailscale.mjs'

/**
 * @param {{ get(): { share: boolean }, save(next: { share: boolean }): void, handle(): { update(change: object): Promise<void>, apiUrl: string } | null,
 *   probe?: typeof probeTailscale, serve?: typeof serveApi }} deps
 */
export function createSharing({ get, save, handle, probe = probeTailscale, serve = serveApi }) {
  const apiPort = () => Number(new URL(handle().apiUrl).port)
  const words = (found) => (found.state === 'ok' ? { state: 'ok' } : { state: found.state })
  return {
    /** The names to trust when the API starts, when sharing was left on. */
    async startNames() {
      if (!get().share) return []
      const found = await probe()
      return found.state === 'ok' ? [found.dnsName] : []
    },
    /** After the API is up: put it back on the tailnet when sharing is on. */
    async restore() {
      if (!get().share) return
      const found = await probe()
      if (found.state === 'ok') await serve({ file: found.file, port: apiPort(), on: true })
    },
    /** What the Settings row shows. */
    async state() {
      const found = await probe()
      return { on: get().share, tailscale: words(found), ...(found.state === 'ok' ? { address: `https://${found.dnsName}` } : {}) }
    },
    /** @returns {Promise<{ ok: true } | { error: string, message?: string }>} */
    async set(on) {
      const found = await probe()
      if (on) {
        if (found.state !== 'ok') return { error: found.state }
        await handle().update({ trustedHosts: [found.dnsName] })
        const served = await serve({ file: found.file, port: apiPort(), on: true })
        if (served.error) { await handle().update({ trustedHosts: [] }); return served }
        save({ share: true })
        return { ok: true }
      }
      if (found.state === 'ok') await serve({ file: found.file, port: apiPort(), on: false })
      await handle().update({ trustedHosts: [] })
      save({ share: false })
      return { ok: true }
    },
  }
}
