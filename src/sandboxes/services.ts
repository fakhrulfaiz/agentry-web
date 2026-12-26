/** Where sandboxes and bots can run: this machine, and each sandbox service Agentry is connected to. Pure; the hook is `use-locations.ts`. */
import type { SandboxEnvironment, SandboxPlace, SandboxProvider, SandboxServiceList } from '@/api/types'

/** This machine: the person's own computer in the desktop app, else the server. */
export const HERE = 'here'

export interface Location {
  id: string
  name: string
  /** The provider that makes sandboxes there. */
  provider: string
  /** Absent for this machine, and with an API that knows one service only. */
  serviceId?: string
  isDefault: boolean
  isDown: boolean
  /** Why it is down. */
  reason?: string
  /** Sandboxes start there, but Agentry chats cannot run in them. */
  hasNoChat?: boolean
}

const down = (provider: SandboxProvider) => (provider.available === false ? { isDown: true, reason: provider.reason ?? 'Not available right now.' } : { isDown: false })

/** What working without a sandbox is called. A browser does not name the machine; only the desktop app does. */
export const NO_SANDBOX = 'No sandbox'

/** @param inApp - the desktop app, where Agentry's machine is the person's own computer and has folders to choose. */
export function locationsOf(providers: readonly SandboxProvider[], services: SandboxServiceList | null, inApp: boolean): Location[] {
  const out: Location[] = []
  // On the person's own computer the server is that computer, so it is not listed twice.
  const here = providers.find((p) => p.name === 'host') ?? providers.find((p) => p.name === 'local')
  if (here !== undefined) out.push({ id: HERE, name: inApp && here.name === 'host' ? 'This computer' : NO_SANDBOX, provider: inApp ? here.name : 'local', isDefault: services === null ? here.default : services.default_id === null, ...down(here) })
  if (services !== null) {
    for (const service of services.data) {
      out.push({
        id: service.id, name: service.name, provider: 'sandbox', serviceId: service.id, isDefault: service.is_default, isDown: service.state === 'down',
        ...(service.state === 'down' ? { reason: service.message ?? 'Not reachable' } : {}),
        ...(service.state === 'no_chat_helper' ? { hasNoChat: true } : {}),
      })
    }
  }
  for (const provider of providers) {
    if (provider.name === 'host' || provider.name === 'local' || (provider.name === 'sandbox' && services !== null)) continue
    out.push({ id: provider.name, name: provider.name === 'sandbox' ? 'Isolated sandbox' : provider.name, provider: provider.name, isDefault: provider.default, ...down(provider) })
  }
  return out
}

/** Where a form starts: the default, unless it is down. */
export const startLocation = (locations: readonly Location[]): Location | undefined => locations.find((l) => l.isDefault && !l.isDown) ?? locations.find((l) => !l.isDown) ?? locations[0]

/** Where a new sandbox can go: a browser offers the sandbox services, when there are any. */
export function newSandboxLocations(locations: readonly Location[], inApp: boolean): Location[] {
  const real = locations.filter((l) => l.id !== HERE)
  return inApp || real.length === 0 ? [...locations] : real
}

export const serviceLocations = (locations: readonly Location[]): Location[] => locations.filter((l) => l.provider === 'sandbox')

/** Where a sandbox is; undefined when its service is not connected any more. */
export function locationOf(env: Pick<SandboxEnvironment, 'provider' | 'provider_metadata'>, locations: readonly Location[]): Location | undefined {
  if (env.provider === 'host' || env.provider === 'local') return locations.find((l) => l.id === HERE)
  if (env.provider !== 'sandbox') return locations.find((l) => l.provider === env.provider)
  const service = env.provider_metadata?.service_id
  const services = serviceLocations(locations)
  return service === undefined ? (services.length === 1 ? services[0] : undefined) : services.find((l) => l.serviceId === undefined || l.serviceId === service)
}

/** The service's own machine a sandbox runs on. Two services can use the same id for theirs. */
export function placeOf(env: Pick<SandboxEnvironment, 'sandbox' | 'provider_metadata'>, places: readonly SandboxPlace[]): SandboxPlace | undefined {
  const service = env.provider_metadata?.service_id
  return places.find((p) => p.id === env.sandbox?.place && (p.service_id === undefined || service === undefined || p.service_id === service))
}

/** The machines, named by their service once there are several services ("Docker" on both says nothing). */
export function namePlaces(places: readonly SandboxPlace[], services: SandboxServiceList | null): SandboxPlace[] {
  if (services === null || services.data.length < 2) return [...places]
  return places.map((place) => {
    const service = services.data.find((one) => one.id === place.service_id)
    if (service === undefined) return place
    const isOnly = places.filter((one) => one.service_id === place.service_id).length === 1
    return { ...place, name: isOnly ? service.name : `${service.name}, ${place.name}` }
  })
}

/** The sandboxes, each on a service that is down or gone saying so. */
export function markUnreachable(environments: readonly SandboxEnvironment[], services: SandboxServiceList | null): SandboxEnvironment[] {
  if (services === null) return [...environments]
  const locations = locationsOf([], services, false)
  return environments.map((env) => {
    if (env.provider !== 'sandbox') return env
    const at = locationOf(env, locations)
    if (at !== undefined && !at.isDown) return env
    return { ...env, unreachable: at === undefined ? 'Its sandbox service is not connected' : `${at.name} is not reachable` }
  })
}

/** The name of a sandbox's service, once there are several to tell apart. */
export function serviceNameOf(env: Pick<SandboxEnvironment, 'provider' | 'provider_metadata'>, services: SandboxServiceList | null): string | undefined {
  return services === null || services.data.length < 2 || env.provider !== 'sandbox' ? undefined : services.data.find((one) => one.id === env.provider_metadata?.service_id)?.name
}

/** An address that means "this same machine". On a server that is the server, not the computer the person sits at. */
export function isLoopback(address: string): boolean {
  try {
    const host = new URL(address.trim()).hostname.replace(/^\[|\]$/gu, '')
    return host === 'localhost' || host === '::1' || host.startsWith('127.')
  } catch {
    return false
  }
}
