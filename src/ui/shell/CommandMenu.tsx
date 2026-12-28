'use client'

/** The Ctrl+K menu: go to any chat (by its title or what was said in it), bot, page or setting, or start something. */
import { CommandPalette, CommandPaletteInput } from '@astryxdesign/core/CommandPalette'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { VStack } from '@astryxdesign/core/VStack'
import type { SearchSource } from '@astryxdesign/core/Typeahead'
import { ChatBubbleLeftIcon, Cog6ToothIcon, PencilSquareIcon, PlusIcon, SparklesIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef } from 'react'
import { api } from '@/api/client'
import { BotIcon } from '@/ui/icons/BotIcon'
import { useStoredChoice } from '@/ui/shared/FilterChips'
import { showSettings, SETTINGS_PAGES } from '@/ui/settings/settings-index'
import { ago } from '@/ui/sandboxes/overview'
import { askAgentryStore } from './ask-agentry-store'
import { foundHref, marked, matching, type CommandItem } from './command-items'
import { commandMenu } from './command-menu-store'
import { useFeature } from './features'
import { sessionTitle } from './group'
import { BOT_PAGES, CHAT_PAGES } from './pages'

/** How long typing must rest before the messages are searched. */
const REST_MS = 120
const RECENT = 6

function commands(botsOn: boolean, chatOn: boolean): CommandItem[] {
  const page = (group: string, prefix: string) => ({ id, label, href, icon }: (typeof CHAT_PAGES)[number]): CommandItem => ({ id: `${prefix}:${id}`, label, auxiliaryData: { group, href, icon } })
  return [
    ...(chatOn ? [
      { id: 'do:chat', label: 'New chat', auxiliaryData: { group: 'Start', href: '/?fresh=1', icon: PencilSquareIcon } },
      { id: 'do:ask', label: 'Ask Agentry', auxiliaryData: { group: 'Start', run: () => askAgentryStore.open(), icon: SparklesIcon, words: ['help'] } },
      { id: 'do:agent', label: 'New agent', auxiliaryData: { group: 'Start', href: '/agents?new=1', icon: PlusIcon, words: ['create agent'] } },
    ] : []),
    ...(chatOn ? CHAT_PAGES.map(page('Pages', 'page')) : []),
    ...(botsOn ? [{ id: 'bots:all', label: 'Bots', auxiliaryData: { group: chatOn ? 'Bots' : 'Pages', href: '/bots', icon: BotIcon } }, ...BOT_PAGES.map(page(chatOn ? 'Bots' : 'Pages', 'bots'))] : []),
    ...SETTINGS_PAGES.flatMap((setting): CommandItem[] => (setting.id === undefined ? [] : [{ id: `set:${setting.id}`, label: setting.label, auxiliaryData: { group: 'Settings', run: () => showSettings(setting.id!, 'push'), icon: Cog6ToothIcon, words: ['settings', ...setting.synonyms] } }])),
  ]
}

const chatItem = (id: string, title: string, href: string, at: number, isBot: boolean, group: string): CommandItem => ({ id: `chat:${id}`, label: title || 'Untitled chat', auxiliaryData: { group, href, icon: isBot ? BotIcon : ChatBubbleLeftIcon, at } })

/** Offers `known` at once and what the API finds a moment later. */
function sourceOf(known: CommandItem[], botsOn: boolean, steps: boolean, seen: (items: CommandItem[]) => void): SearchSource<CommandItem> {
  let latest = 0
  let recent: Promise<CommandItem[]> | undefined
  let bots: Promise<CommandItem[]> | undefined
  const chats = () => (recent ??= api.listSessions({ limit: 100 }).then((page) => page.data.map((s) => chatItem(s.id, sessionTitle(s), `/c/${encodeURIComponent(s.id)}`, s.last_active_at, false, 'Chats')), () => []))
  const people = () => (bots ??= !botsOn ? Promise.resolve([]) : api.listBots().then((list) => list.data.map((bot): CommandItem => ({ id: `bot:${bot.id}`, label: bot.name, auxiliaryData: { group: 'Bots', href: `/bots/${encodeURIComponent(bot.id)}`, icon: BotIcon, words: [bot.handle] } })), () => []))
  const show = (items: CommandItem[]) => { seen(items); return items }
  return {
    cancel() { latest += 1 },
    async bootstrap() {
      const [newest] = await Promise.all([chats(), people()])
      return show([...newest.slice(0, RECENT).map((item) => ({ ...item, auxiliaryData: { ...item.auxiliaryData, group: 'Recent' } })), ...known.filter((item) => item.auxiliaryData.group !== 'Settings' && !item.id.startsWith('bots:'))])
    },
    async search(query) {
      const mine = ++latest
      await new Promise((resolve) => setTimeout(resolve, REST_MS))
      if (mine !== latest) return []
      const everyBot = await people()
      const here = matching([...everyBot, ...known], query)
      const found = await api.searchChats(query.trim(), steps).then((list) => list.data.map((chat): CommandItem => {
        const bot = chat.bot_id === null ? undefined : everyBot.find((item) => item.id === `bot:${chat.bot_id}`)?.label
        const item = chatItem(chat.session_id, bot === undefined || chat.title === bot ? chat.title : [bot, chat.title].filter(Boolean).join(' · '), foundHref(chat), chat.at, chat.bot_id !== null, 'Chats')
        return chat.in === 'title' || chat.snippet === null ? item : { ...item, auxiliaryData: { ...item.auxiliaryData, said: { by: chat.in, text: chat.snippet } } }
        // An older API has no search in messages: the titles of the newest chats then.
      }), async () => matching(await chats(), query))
      return show([...here, ...found])
    },
  }
}

function Row({ item, query }: { item: CommandItem; query: string }) {
  const { icon, said, at, group } = item.auxiliaryData
  return (
    <HStack gap={3} vAlign="center" wrap="nowrap" width="100%">
      {icon !== undefined && <Icon icon={icon} size="sm" color="secondary" />}
      <StackItem size="fill">
        <VStack gap={0}>
          <Text maxLines={1}>{item.label}</Text>
          {said !== undefined && (
            <Text type="supporting" maxLines={1}>
              {said.by === 'user' ? 'You: ' : said.by === 'step' ? 'Step: ' : ''}
              {marked(said.text, query).map((part, index) => (part.isMatch ? <Text key={index} type="supporting" weight="semibold" color="primary">{part.text}</Text> : part.text))}
            </Text>
          )}
        </VStack>
      </StackItem>
      {at !== undefined ? <Text type="supporting" textWrap="nowrap">{ago(at)}</Text> : group === 'Settings' ? <Text type="supporting">Settings</Text> : null}
    </HStack>
  )
}

export function CommandMenu() {
  const isOpen = commandMenu.use()
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // An editor that has its own Ctrl+K (a link in a document) has taken it already.
      if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      commandMenu.set(true)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
  // Made new with each opening, so the lists are fresh.
  return isOpen ? <OpenMenu /> : null
}

function OpenMenu() {
  const router = useRouter()
  const botsOn = useFeature('bots')
  const chatOn = useFeature('chat')
  const [looksIn, setLooksIn] = useStoredChoice('search-in', 'messages', ['messages', 'steps'])
  const items = useRef(new Map<string, CommandItem>())
  const query = useRef('')
  const source = useMemo(() => {
    const inner = sourceOf(commands(botsOn, chatOn), botsOn, looksIn === 'steps', (shown) => { items.current = new Map(shown.map((item) => [item.id, item])) })
    return { ...inner, search: (text: string) => { query.current = text; return inner.search(text) } }
  }, [botsOn, chatOn, looksIn])
  const pick = (id: string) => {
    const data = items.current.get(id)?.auxiliaryData
    commandMenu.set(false)
    if (data?.run !== undefined) data.run()
    else if (data?.href !== undefined) router.push(data.href)
  }
  return (
    <CommandPalette
      isOpen
      onOpenChange={commandMenu.set}
      label="Search"
      input={(
        <CommandPaletteInput
          placeholder="Search chats, bots, pages and settings"
          endContent={(
            <ToggleButton
              label="Steps" size="sm" tooltip="Also search what agents did" icon={<Icon icon={WrenchScrewdriverIcon} size="sm" />}
              isPressed={looksIn === 'steps'} onPressedChange={(isOn) => setLooksIn(isOn ? 'steps' : 'messages')}
            />
          )}
        />
      )}
      searchSource={source}
      value=""
      onValueChange={pick}
      renderItem={(item) => <Row item={item} query={query.current} />}
      emptySearchText="Nothing found"
    />
  )
}
