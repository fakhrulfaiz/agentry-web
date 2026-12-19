'use client'

/**
 * Bot mode is the URL prefix `/bots`. A page that shows in both modes (Scheduled, Files, Plugins, Sandboxes,
 * Published) builds its own links with this, so a link on `/bots/scheduled` stays on `/bots/scheduled/...`.
 */
import { usePathname } from 'next/navigation'

/** Bot mode's own words for the pages Chat mode names differently. */
const BOT_NAMES: Record<string, string> = { artifacts: 'files', plugins: 'apps', sandboxes: 'computers', c: 'chat' }

/**
 * `path` as seen from the mode: `/scheduled/x` becomes `/bots/scheduled/x` in Bot mode, and `/sandboxes/e` becomes
 * `/bots/computers/e` (Files, Apps and Computers are Bot mode's names for Artifacts, Plugins and Sandboxes), and a
 * chat `/c/s` becomes `/bots/chat/s`.
 */
export function sectionHref(path: string, inBots: boolean): string {
  if (!inBots || !path.startsWith('/') || path === '/') return path
  const [, first = '', rest = ''] = /^\/([^/?#]*)(.*)$/.exec(path) ?? []
  return `/bots/${BOT_NAMES[first] ?? first}${rest}`
}

/** True on any `/bots` page. */
export function useInBotMode(): boolean {
  return (usePathname() ?? '').startsWith('/bots')
}

/** A function that turns a section path into the link for the current mode. */
export function useSectionHref(): (path: string) => string {
  const inBots = useInBotMode()
  return (path) => sectionHref(path, inBots)
}
