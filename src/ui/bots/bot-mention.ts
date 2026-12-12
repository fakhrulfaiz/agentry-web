/**
 * The `@` picker of a bot chat: the bots the current bot can ask, Agentry first. Picking one inserts
 * `@handle `; the bot itself hands the request over (the API relays the answer in the same chat).
 */
import type { ChatComposerTrigger } from '@astryxdesign/core/Chat'
import type { SearchableItem } from '@astryxdesign/core/Typeahead'
import type { Bot } from '@/api/types'

/** The bots `self` may ask: everyone but itself, narrowed by its contact scope; the crown always stays. */
export function reachableBots(bots: readonly Bot[], self: Bot): Bot[] {
  const scope = self.contact_scope
  return bots
    .filter((bot) => bot.id !== self.id && (bot.crowned === true || scope === null || scope.includes(bot.id)))
    .sort((a, b) => Number(b.crowned === true) - Number(a.crowned === true))
}

type MentionItem = SearchableItem<{ name: string; description: string; handle: string }>

/** A trigger for the composer, or `null` when there is nobody to ask. */
export function mentionTrigger(bots: readonly Bot[], self: Bot): ChatComposerTrigger | null {
  const items: MentionItem[] = reachableBots(bots, self).map((bot) => ({
    id: bot.id,
    label: bot.handle,
    auxiliaryData: { name: bot.name, description: bot.description ?? '', handle: bot.handle },
  }))
  if (items.length === 0) return null
  const search = (raw: string): MentionItem[] => {
    const q = raw.trim().toLowerCase().replace(/^@/u, '')
    return q === '' ? items : items.filter((item) => `${item.label} ${item.auxiliaryData?.name ?? ''}`.toLowerCase().includes(q))
  }
  return {
    character: '@',
    searchSource: { search, bootstrap: () => items },
    menuLabel: 'Ask a bot',
    emptySearchText: 'No matching bot',
    renderItem: (item) => `@${item.label} — ${(item.auxiliaryData as { name: string }).name}`,
    onSelect: (item) => `@${item.label} `,
  } as ChatComposerTrigger
}
