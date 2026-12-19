/** Where `publish_site` can put a site, and the Vault secret each host needs. */
import type { PublishDestination } from '@/api/types'

export interface PublishHost {
  id: PublishDestination
  name: string
  /** The Vault secret holding its token; null when the API server sets it up itself. */
  secret: string | null
  /** Where the person creates that token. */
  tokenUrl: string | null
}

export const PUBLISH_HOSTS: readonly PublishHost[] = [
  { id: 'netlify', name: 'Netlify', secret: 'NETLIFY_TOKEN', tokenUrl: 'https://app.netlify.com/user/applications#personal-access-tokens' },
  { id: 'vercel', name: 'Vercel', secret: 'VERCEL_TOKEN', tokenUrl: 'https://vercel.com/account/tokens' },
  { id: 'agentry', name: 'Agentry link', secret: null, tokenUrl: null },
]

export const hostName = (id: PublishDestination): string => PUBLISH_HOSTS.find((host) => host.id === id)!.name

export const SITE_STARTERS: readonly { label: string; text: string }[] = [
  { label: 'Landing page', text: 'A one-page landing page for ' },
  { label: 'Portfolio', text: 'A portfolio showing my work: ' },
  { label: 'Event page', text: 'An event page with the date, place and schedule for ' },
  { label: 'Link list', text: 'A simple page of links to ' },
  { label: 'Docs', text: 'A small documentation site explaining ' },
  { label: 'Calculator', text: 'A calculator that works out ' },
]

/** The message that asks an agent to build and publish. */
export const publishPrompt = (description: string, host: PublishDestination): string =>
  `Build this as a website with an index.html, then publish it with publish_site (destination "${host}"): ${description.trim()}`

/** The hosts a site can go to now: a saved Vault token, or an Agentry link (known to be on once any site used one). */
export function usableHosts(vault: { data: { name: string }[] } | null, sites: { destination: PublishDestination }[], destinations?: { data: { id: PublishDestination }[] } | null): PublishHost[] {
  // The server's own answer wins; the guess below is for when it could not be asked.
  if (destinations) {
    const ready = new Set(destinations.data.map((d) => d.id))
    return PUBLISH_HOSTS.filter((host) => ready.has(host.id))
  }
  const saved = new Set((vault?.data ?? []).map((secret) => secret.name))
  const agentry = sites.some((s) => s.destination === 'agentry')
  return PUBLISH_HOSTS.filter((host) => host.secret === null ? agentry : saved.has(host.secret))
}
