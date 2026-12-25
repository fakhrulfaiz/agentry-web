'use client'

import { IconButton } from '@astryxdesign/core/IconButton'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Icon } from '@astryxdesign/core/Icon'
import { colorVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import { PlusIcon, Squares2X2Icon, XMarkIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { VStack } from '@astryxdesign/core/VStack'
import { OfficeLoading } from './office/OfficeLoading'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { OAIAgent } from '@/api/types'
import { useKanban } from '@/kanban/use-kanban'
import { useCardLayer } from '@/ui/kanban/use-card-layer'
import { environmentName } from '@/ui/sandboxes/format'
import { screenUrl } from '@/ui/shared/DesktopScreen'
import { useProblems } from '@/problems/use-problems'
import { money } from '@/usage/format'
import { usePrefersReducedMotion } from '@/ui/chat/use-reduced-motion'
import { isTypingTarget } from './office/keys'
import { SandboxPanel } from './office/SandboxPanel'
import { SitePanel } from './office/SitePanel'
import { StationPanel } from './office/StationPanel'
import { STATIONS, type StationKind } from './office/station-spots'
import { useOfficeSpend } from './office/use-office-spend'
import { useOfficeSites } from './office/use-office-sites'
import { useOfficeSandboxes } from './office/use-office-sandboxes'
import { OfficeChat } from './office/OfficeChat'
import { OfficeFinder } from './office/OfficeFinder'
import { KanbanPanel } from './office/KanbanPanel'
import { botCard, runningCards, wallColumns } from './office/kanban-wall'
import { usePacedCards } from './office/use-paced-cards'
import { OfficeMap } from './office/OfficeMap'
import { EMPTY_MAP, type MapSnapshot } from './office/office-map'
import { OfficeShortcuts } from './office/OfficeShortcuts'
import { OfficeToolbar } from './office/OfficeToolbar'
import { useCanDraw3d } from './office/use-can-draw-3d'
import { useNewBot } from './use-new-bot'
import { currentSeason } from './office/Seasonal'
import { useOfficeSound } from './office/use-office-sound'
import { CANVAS_W, teamRoomDepth } from './office/layout'
import { statusWords } from './BotStatusMark'
import { officeActivity } from './office/office-activity'
import { botPanel } from './panel-store'
import { botChats, chatHref } from './room-navigation'
import { botRows } from './bot-rows'
import { botMascotOf } from './BotAvatar'
import { BotDock } from './BotDock'
import { useBotRoster } from './use-bot-roster'
import type { OfficeBot } from './office/BotAvatar'

const styles = stylex.create({
  // The scene fills the whole slot; the controls float over it.
  stage: { position: 'relative', flexGrow: 1, minBlockSize: 0, inlineSize: '100%', overflow: 'hidden', backgroundColor: colorVars['--color-background-body'] },
  // Under the bar, above the 3D name tags.
  alerts: { position: 'absolute', insetBlockStart: 64, insetInlineStart: spacingVars['--spacing-3'], maxInlineSize: 'min(480px, calc(100% - 24px))', zIndex: 100000000 },
  empty: { position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
  emptyCard: { pointerEvents: 'auto', backgroundColor: colorVars['--color-background-surface'], padding: spacingVars['--spacing-6'], borderRadius: 16 },
})

const BotsOfficeScene = dynamic(() => import('./office/BotsOfficeScene'), { ssr: false, loading: () => <OfficeLoading label="Setting up the office" /> })

/** How often the office rereads what the bots are doing, while the tab is visible. */
const REFRESH_MS = 10_000
/** After you send a line, how long the bot stays at its desk even if the turn is already over. */
const SUMMON_MS = 12_000
const COMPUTER_LIGHT: Record<string, string> = { ready: '#34d399', asleep: '#6b7280', starting: '#fbbf24', unreachable: '#f87171' }
/** A site counts as just published for this long. */
const NEW_SECONDS = 300
const hostOf = (url: string) => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}
const RACK_LIGHT = {
  running: '#34d399',
  stopped: '#6b7280',
  provisioning: '#fbbf24',
  deleting: '#fbbf24',
  unknown: '#fbbf24',
  failed: '#f87171',
  gone: '#f87171',
} as const

export function BotsOfficePage() {
  const canDraw = useCanDraw3d()
  const router = useRouter()
  const roster = useBotRoster()
  const [walkMode, setWalkMode] = useState(false)
  const rows = useMemo(() => {
    const all = botRows({
      bots: roster.bots,
      rooms: roster.rooms,
      statusByRoomId: roster.statusByRoomId,
      lastAtByRoomId: roster.lastAtByRoomId,
      routineByBotId: roster.routineByBotId,
      needs: roster.needs,
      query: '',
    })
    return [...all].sort((a, b) => Number(Boolean(b.bot.crowned)) - Number(Boolean(a.bot.crowned)))
  }, [roster.bots, roster.rooms, roster.statusByRoomId, roster.lastAtByRoomId, roster.routineByBotId, roster.needs])

  // The Kanban wall: only the current bots' cards. A failed list leaves the wall empty and the panel shows why.
  const board = useKanban()
  const botIds = useMemo(() => new Set(roster.bots.map((bot) => bot.id)), [roster.bots])
  const cards = useMemo(() => (board.cards === null ? null : board.cards.filter((c) => c.assignee !== null && botIds.has(c.assignee))), [board.cards, botIds])
  const botAgents = useMemo(() => roster.bots.map((bot) => ({ id: bot.id, name: bot.name }) as OAIAgent), [roster.bots])
  const cardLayer = useCardLayer({ board, cards: cards ?? [], agents: botAgents, isAssigneeRequired: true })
  // The wall, tray and desks change when a bot gets there; the walks, the panel and the drawer follow the board.
  const reducedMotion = usePrefersReducedMotion()
  const [paced, onCardStop] = usePacedCards(cards, !reducedMotion)
  const cardByBotId = useMemo(() => runningCards(paced ?? []), [paced])
  const hueOf = useMemo(() => new Map(roster.bots.map((bot) => [bot.id, botMascotOf(bot).color] as const)), [roster.bots])
  const wall = useMemo(() => wallColumns(paced ?? [], (id) => hueOf.get(id) ?? null), [paced, hueOf])
  const reviewCount = wall.find((column) => column.id === 'review')?.count ?? 0

  const { refresh } = roster
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [refresh])

  /** The one panel open over the office. */
  const [panel, setPanel] = useState<{ kind: 'chat' | 'sandbox' | 'site'; id: string } | { kind: 'station'; id: StationKind } | { kind: 'find' } | { kind: 'shortcuts' } | { kind: 'kanban'; focus?: 'review' } | null>(null)
  const mapRef = useRef<MapSnapshot>(EMPTY_MAP)
  const [spot, setSpot] = useState<{ x: number; y: number; seq: number } | null>(null)
  const [isSoundOn, setIsSoundOn] = useState(false)
  const season = useMemo(() => currentSeason(), [])
  const close = () => setPanel(null)
  const sites = useOfficeSites()
  const spend = useOfficeSpend()
  const { problems, refresh: refreshProblems } = useProblems()
  const [visit, setVisit] = useState<{ botId: string; seq: number } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const { addBot, busy: isAddingBot } = useNewBot()
  const sandboxes = useOfficeSandboxes()
  const [summoned, setSummoned] = useState<Record<string, { text: string; at: number }>>({})
  useEffect(() => {
    const newest = Math.max(0, ...Object.values(summoned).map((s) => s.at))
    if (newest === 0) return
    const timer = setTimeout(() => setSummoned({}), newest + SUMMON_MS - Date.now())
    return () => clearTimeout(timer)
  }, [summoned])
  // A bot you just messaged, or one on a Kanban card (its own chat may be quiet), is at its desk too.
  const officeRows = rows.map((row) => ((summoned[row.bot.id] || cardByBotId.has(row.bot.id)) && row.status === 'available' ? { ...row, status: 'working' as const } : row))

  const activity = officeActivity({
    rows: officeRows,
    rooms: roster.rooms,
    statusByRoomId: roster.statusByRoomId,
    lastTextByRoomId: roster.lastTextByRoomId,
    needs: roster.needs,
    computers: roster.computers,
    cardByBotId,
  })

  const bots: OfficeBot[] = officeRows.map((row) => {
    const now = activity.get(row.bot.id)!
    return {
    id: row.bot.id,
    name: row.bot.name,
    status: row.status,
    isCeo: Boolean(row.bot.crowned),
    departmentId: row.bot.department_id ?? null,
    look: botMascotOf(row.bot),
      onSelect: () => setPanel({ kind: 'chat', id: row.bot.id }),
      bubble: summoned[row.bot.id] && !now.isCalling ? summoned[row.bot.id]!.text.slice(0, 60) : now.bubble,
      isCalling: now.isCalling,
      computerNote: now.computerNote,
      screen: now.screen
        ? { url: screenUrl(now.screen.environmentId), intervalMs: now.screen.isLive ? 3_000 : 60_000 }
        : now.computer && { title: now.computer.title, detail: now.computer.detail, light: COMPUTER_LIGHT[now.computer.state] ?? '#6b7280' },
      // A desktop is watched; another sandbox opens its panel; a server has only the chat.
      onWatch: () => {
        if (now.screen) {
          botPanel.open('watch')
          router.push(chatHref(row.bot.id))
          return
        }
        const own = sandboxes.list.find((env) => env.id === now.computer?.environmentId)
        setPanel(own ? { kind: 'sandbox', id: own.id } : { kind: 'chat', id: row.bot.id })
      },
    }
  })

  useOfficeSound(isSoundOn, bots.filter((bot) => bot.status === 'working' || bot.status === 'queued').length)

  // N, or the button in the bar, goes to the next bot that is waiting for you.
  const waiting = officeRows.filter((row) => row.status === 'needs you').map((row) => row.bot.id).join('|')
  const nextWaiting = useCallback(() => {
    const ids = waiting ? waiting.split('|') : []
    if (ids.length === 0) {
      setNotice('Nobody needs you')
      return
    }
    const next = ids[(ids.indexOf(visit?.botId ?? '') + 1) % ids.length]!
    setVisit((last) => ({ botId: next, seq: (last?.seq ?? 0) + 1 }))
    // Walking, you press E on arrival; otherwise the chat opens straight away.
    if (!walkMode) setPanel({ kind: 'chat', id: next })
  }, [waiting, walkMode, visit])
  const nextWaitingRef = useRef(nextWaiting)
  nextWaitingRef.current = nextWaiting
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'KeyN' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return
      e.preventDefault()
      nextWaitingRef.current()
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])
  useEffect(() => {
    if (notice === null) return
    const timer = setTimeout(() => setNotice(null), 3000)
    return () => clearTimeout(timer)
  }, [notice])

  const racks = sandboxes.list.map((env) => ({
    id: env.id,
    name: environmentName(env),
    light: RACK_LIGHT[env.sandbox!.state],
    onSelect: () => setPanel({ kind: 'sandbox', id: env.id }),
  }))
  const openSandbox = panel?.kind === 'sandbox' ? sandboxes.list.find((env) => env.id === panel.id) : undefined
  const stands = sites.list.map((site) => ({
    id: site.id,
    name: site.name,
    host: hostOf(site.url),
    isNew: Date.now() / 1000 - site.updated_at < NEW_SECONDS,
    onSelect: () => setPanel({ kind: 'site', id: site.id }),
  }))
  const depth = teamRoomDepth(bots, roster.departments, racks.length, stands.length)
  const waitingCount = roster.needs.length + problems.length
  const stations = STATIONS.map((station) => ({
    id: station.kind,
    name: station.name,
    x: station.x,
    y: station.y,
    line: station.kind === 'inbox' ? (waitingCount > 0 ? `${waitingCount} waiting` : 'Empty')
      : station.kind === 'spend' && spend !== null ? `${money(spend)} today` : '',
    alert: station.kind === 'inbox' && waitingCount > 0,
    onSelect: () => setPanel({ kind: 'station', id: station.kind }),
  }))
  const openSite = panel?.kind === 'site' ? sites.list.find((site) => site.id === panel.id) : undefined

  const chatRow = panel?.kind === 'chat' ? officeRows.find((row) => row.bot.id === panel.id) : undefined
  const chatRoomId = chatRow
    ? (roster.needs.find((need) => need.botId === chatRow.bot.id && !need.isCard)?.roomId
      ?? botChats(chatRow.bot.id, roster.rooms).find((room) => roster.statusByRoomId[room.id] !== 'available')?.id
      ?? null)
    : null
  const chatCard = chatRow && botCard(cards ?? [], chatRow.bot.id)

  return (
    <BotDock>
      <div {...stylex.props(styles.stage)}>
        {!roster.loaded ? (
          <OfficeLoading label="Loading your bots" />
        ) : (
          <>
            {!canDraw ? (
              <div {...stylex.props(styles.empty)}><EmptyState title="The Office needs 3D graphics" description="This computer's graphics driver does not offer WebGL." /></div>
            ) : <BotsOfficeScene depth={depth} cards={cards} onCardStop={onCardStop} wall={wall} reviewCount={reviewCount} onOpenCard={cardLayer.open} onOpenKanban={() => setPanel({ kind: 'kanban' })} onOpenReview={() => setPanel({ kind: 'kanban', focus: 'review' })} bots={bots} departments={roster.departments} walkMode={walkMode} racks={racks} visit={visit} sites={stands} errand={sites.fresh} stations={stations} mapRef={mapRef} spot={spot} season={season} />}
            {walkMode && <OfficeMap depth={depth} racks={racks.length} snapshotRef={mapRef} onPick={(x, y) => setSpot((last) => ({ x: Math.min(CANVAS_W - 40, Math.max(40, x)), y: Math.min(depth - 60, Math.max(60, y)), seq: (last?.seq ?? 0) + 1 }))} />}
            <OfficeToolbar
              isWalking={walkMode}
              onWalkChange={setWalkMode}
              onFind={() => setPanel({ kind: 'find' })}
              isSoundOn={isSoundOn}
              onSoundChange={setIsSoundOn}
              onShortcuts={() => setPanel({ kind: 'shortcuts' })}
              onKanban={() => setPanel({ kind: 'kanban' })}
              needsCount={officeRows.filter((row) => row.status === 'needs you').length}
              onNeeds={nextWaiting}
              notice={notice}
            />
            {(roster.error || board.actionError !== null) && (
              <div {...stylex.props(styles.alerts)}>
                <VStack gap={2}>
                  {roster.error && <Banner status="error" title={roster.error} />}
                  {board.actionError !== null && <Banner status="error" title={board.actionError} endContent={<IconButton variant="ghost" label="Dismiss" tooltip="Dismiss" icon={<Icon icon={XMarkIcon} size="sm" />} size="sm" onClick={board.clearActionError} />} />}
                </VStack>
              </div>
            )}
            {canDraw && bots.length === 0 && !roster.error && (
              <div {...stylex.props(styles.empty)}>
                <div {...stylex.props(styles.emptyCard)}>
                  <EmptyState
                    icon={<Icon icon={Squares2X2Icon} size="lg" color="secondary" />}
                    title="No bots yet."
                    actions={<Button label="New bot" icon={<Icon icon={PlusIcon} size="sm" />} variant="primary" isLoading={isAddingBot} onClick={() => void addBot()} />}
                  />
                </div>
              </div>
            )}
            {panel?.kind === 'shortcuts' && <OfficeShortcuts onClose={close} />}
            {panel?.kind === 'kanban' && (
              <KanbanPanel
                cards={cards ?? []}
                botName={(id) => roster.bots.find((bot) => bot.id === id)?.name ?? 'A bot'}
                error={board.error}
                focus={panel.focus}
                onOpen={cardLayer.open}
                onNew={() => cardLayer.create()}
                onClose={close}
              />
            )}
            {cardLayer.layer}
            {panel?.kind === 'find' && (
              <OfficeFinder
                bots={officeRows.map((row) => ({ id: row.bot.id, name: row.bot.name, state: statusWords(row.status), onPick: () => { setVisit((last) => ({ botId: row.bot.id, seq: (last?.seq ?? 0) + 1 })); close() } }))}
                servers={racks.map((rack) => ({ id: rack.id, name: rack.name, state: '', onPick: rack.onSelect }))}
                sites={stands.map((stand) => ({ id: stand.id, name: stand.name, state: stand.host, onPick: stand.onSelect }))}
                onClose={close}
              />
            )}
            {openSandbox && (
              <SandboxPanel key={openSandbox.id} environment={openSandbox} onChanged={sandboxes.replace} onClose={close} />
            )}
            {openSite && (
              <SitePanel
                key={openSite.id}
                site={openSite}
                publisher={roster.bots.find((bot) => bot.id === openSite.bot_id)?.name}
                onRemoved={sites.remove}
                onClose={close}
              />
            )}
            {panel?.kind === 'station' && (
              <StationPanel
                key={panel.id}
                kind={panel.id}
                data={{
                  bots: roster.bots,
                  needs: roster.needs.flatMap((need) => (need.botId ? [{ botId: need.botId, name: roster.bots.find((bot) => bot.id === need.botId)?.name ?? 'A bot', summary: need.prompt }] : [])),
                  problems,
                  onOpenChat: (botId) => setPanel({ kind: 'chat', id: botId }),
                  onProblemsChanged: () => void refreshProblems(),
                }}
                onClose={close}
              />
            )}
            {chatRow && (
              <OfficeChat
                key={chatRow.bot.id}
                bot={chatRow.bot}
                rooms={roster.rooms}
                roomId={chatRoomId}
                {...(chatCard ? { card: chatCard } : {})}
                onGiveCard={cardLayer.create}
                onSent={(text) => setSummoned((old) => ({ ...old, [chatRow.bot.id]: { text, at: Date.now() } }))}
                onClose={close}
              />
            )}
          </>
        )}
      </div>
    </BotDock>
  )
}
