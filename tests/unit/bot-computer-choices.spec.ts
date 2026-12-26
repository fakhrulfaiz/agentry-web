import { describe, expect, it } from 'vitest'
import type { SandboxEnvironment, SandboxPlace, SandboxProvider, SandboxServiceList } from '@/api/types'
import { isLoopback, locationOf, locationsOf, markUnreachable, namePlaces, newSandboxLocations, placeOf, startLocation } from '@/sandboxes/services'
import { computerChoices, computerLocation, computerTitle } from '@/ui/bots/computer'

const provider = (name: string, more: Partial<SandboxProvider> = {}): SandboxProvider => ({ object: 'sandbox.provider', name, default: false, capabilities: { templateFields: [], files: true, exec: true }, ...more }) as SandboxProvider
const list = (here: 'computer' | 'server', ...rows: Array<[id: string, name: string, state?: 'ready' | 'down']>): SandboxServiceList => ({
  object: 'list', here, default_id: null, can_manage: true,
  data: rows.map(([id, name, state = 'ready']) => ({ id, object: 'agent.sandbox_service', name, managed: false, is_default: false, state, ...(state === 'down' ? { message: 'The sandbox service is not reachable' } : {}) })),
})
const box = (service: string | undefined, id = 'env_1'): SandboxEnvironment => ({ id, object: 'agent.environment', type: 'self_hosted', status: 'connected', provider: 'sandbox', created_at: 1, sandbox: { state: 'running', place: 'service' }, provider_metadata: service === undefined ? {} : { service_id: service } }) as SandboxEnvironment

describe('where things run', () => {
  it('the desktop app: this computer first and by default, then the services; one that is down says why and is never the start', () => {
    const services = list('computer', ['sbs_a', 'Home Docker'], ['sbs_b', 'Office', 'down'])
    const locations = locationsOf([provider('local'), provider('host'), provider('sandbox')], services, true)
    expect(locations.map((l) => `${l.name}${l.isDown ? ' (down)' : ''}`)).toEqual(['This computer', 'Home Docker', 'Office (down)'])
    expect(startLocation(locations)?.name).toBe('This computer')
    expect(startLocation(locationsOf([provider('host')], { ...services, default_id: 'sbs_b', data: services.data.map((s) => ({ ...s, is_default: s.id === 'sbs_b' })) }, true))?.name).toBe('This computer')
  })
  it('a browser names no machine: working without a sandbox is just that, and a new sandbox goes to a service', () => {
    const locations = locationsOf([provider('local'), provider('host'), provider('sandbox')], list('computer', ['sbs_a', 'Home Docker']), false)
    expect(locations.map((l) => [l.name, l.provider])).toEqual([['No sandbox', 'local'], ['Home Docker', 'sandbox']])
    expect(newSandboxLocations(locations, false).map((l) => l.name)).toEqual(['Home Docker'])
    expect(newSandboxLocations(locations, true)).toHaveLength(2)
  })
  it('an older API without the list still offers its one sandbox service', () => {
    expect(locationsOf([provider('local'), provider('sandbox', { default: true })], null, false).map((l) => [l.name, l.isDefault])).toEqual([['No sandbox', false], ['Isolated sandbox', true]])
  })
  it('two services with the same machine id are not mixed up, and a sandbox of a removed service is unreachable, never on another', () => {
    const services = list('server', ['sbs_a', 'Home Docker'], ['sbs_b', 'Office'])
    const machine = (service: string) => ({ id: 'service', name: 'Docker', service_id: service, kind: 'docker', default: true, available: true, capabilities: { reset: true, isolated: true, gpu: false } }) as SandboxPlace
    const places = namePlaces([machine('sbs_a'), machine('sbs_b')], services)
    expect(placeOf(box('sbs_b'), places)?.name).toBe('Office')
    const locations = locationsOf([provider('local')], services, false)
    expect(locationOf(box('sbs_gone'), locations)).toBeUndefined()
    expect(markUnreachable([box('sbs_a'), box('sbs_gone')], services).map((e) => e.unreachable)).toEqual([undefined, 'Its sandbox service is not connected'])
  })
  it('knows an address that is the server itself', () => {
    expect(['http://127.0.0.1:3090', 'http://localhost:3090', 'http://[::1]:3090', 'https://sandbox.example.com', 'nonsense'].map(isLoopback)).toEqual([true, true, true, false, false])
  })
})

describe('what a bot can work on', () => {
  it('its own folder or one you choose on this computer; the four sandbox kinds on a service; nothing to choose on a server', () => {
    const kinds = (name: string) => computerChoices({ provider: name }).map((c) => c.kind)
    expect(kinds('host')).toEqual(['server', 'sandbox'])
    expect(kinds('sandbox')).toEqual(['shared', 'own', 'desktop', 'sandbox'])
    expect(kinds('local')).toEqual(['server'])
  })
  it('is on the service it names; one that is gone is nowhere, not on this computer', () => {
    const locations = locationsOf([provider('host')], list('computer', ['sbs_a', 'Home Docker'], ['sbs_b', 'Office']), true)
    expect(computerLocation({ kind: 'own', environment_id: null, service_id: 'sbs_b' }, locations, null)?.name).toBe('Office')
    expect(computerLocation({ kind: 'own', environment_id: null, service_id: 'sbs_gone' }, locations, null)).toBeUndefined()
    expect(computerTitle({ kind: 'shared', environment_id: null, service_id: 'sbs_a' }, locations)).toBe('Shared computer on Home Docker')
    expect(computerTitle({ kind: 'server', environment_id: null }, locations)).toBe('This computer')
  })
})
