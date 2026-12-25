'use client'

/** What a station holds: skills, schedules, the mailbox, spend, files, replays or connected apps. */
import { ArrowDownTrayIcon, PlayIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import Link from 'next/link'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { Bot, BotReplay, Problem, ReplayStep, SessionArtifactEntry } from '@/api/types'
import { deliverableEntries, toArtifact } from '@/artifacts/artifact'
import { artifactUrl } from '@/artifacts/kind'
import { goToLogin } from '@/chat/use-conversation'
import { appName } from '@/connectors/catalog'
import { useConnectionStatus } from '@/connectors/status'
import { money, rangeDates } from '@/usage/format'
import { ProblemRows } from '@/ui/problems/ProblemRows'
import { ReplayPlayer } from '@/ui/preview/ReplayPlayer'
import { AppLogo } from '@/ui/shared/AppLogo'
import { OfficePanel } from './OfficePanel'
import type { StationKind } from './station-spots'

const styles = stylex.create({ list: { overflowY: 'auto', flexGrow: 1, minHeight: 0 } })
/** Chats read for files: the newest few of each bot. */
const CHATS_PER_BOT = 3

export interface StationData {
  bots: readonly Bot[]
  needs: readonly { botId: string; name: string; summary: string }[]
  problems: readonly Problem[]
  onOpenChat(botId: string): void
  onProblemsChanged(): void
}

function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(async () => {
    try {
      setData(await load())
      setError(null)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load this.')
    }
  }, [load])
  useEffect(() => void run(), [run])
  return { data, error, reload: run }
}

function Loaded<T>({ state, empty, children }: { state: { data: T[] | null; error: string | null; reload(): void }; empty: string; children(rows: T[]): ReactNode }) {
  if (state.error) return <Banner status="error" title={state.error} endContent={<Button label="Retry" size="sm" onClick={state.reload} />} />
  if (state.data === null) return <Spinner size="sm" aria-label="Loading" />
  if (state.data.length === 0) return <Text type="supporting" color="secondary">{empty}</Text>
  return <>{children(state.data)}</>
}

function Row({ title, detail, media, action }: { title: string; detail?: string; media?: ReactNode; action?: ReactNode }) {
  return (
    <HStack gap={2} vAlign="center">
      {media}
      <StackItem size="fill">
        <VStack gap={0}>
          <Text weight="medium" maxLines={1}>{title}</Text>
          {detail !== undefined && <Text type="supporting" color="secondary" maxLines={2}>{detail}</Text>}
        </VStack>
      </StackItem>
      {action}
    </HStack>
  )
}

function Skills() {
  const state = useLoad(useCallback(() => api.listInstalledSkills('library'), []))
  return (
    <Loaded state={state} empty="No skills in your Library yet.">
      {(skills) => skills.map((skill) => <Row key={skill.id} title={skill.name} detail={skill.status === 'pending_review' ? 'Waiting for your review' : skill.description} />)}
    </Loaded>
  )
}

function Schedules() {
  const state = useLoad(useCallback(() => api.listSchedules({ limit: 30 }).then((page) => page.data), []))
  const [running, setRunning] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = async (id: string) => {
    setRunning(id)
    setError(null)
    try {
      await api.runSchedule(id)
      await state.reload()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not run it.')
    } finally {
      setRunning(null)
    }
  }
  return (
    <>
      {error && <Banner status="error" title={error} />}
      <Loaded state={state} empty="Nothing is scheduled.">
        {(schedules) => schedules.map((schedule) => (
          <Row
            key={schedule.id}
            title={schedule.title}
            detail={schedule.running ? 'Running now' : schedule.next_run_at ? `Next ${new Date(schedule.next_run_at).toLocaleString()}` : schedule.status}
            action={<IconButton label="Run now" tooltip="Run now" icon={<Icon icon={PlayIcon} size="sm" />} size="sm" variant="ghost" isLoading={running === schedule.id} isDisabled={schedule.running} onClick={() => void run(schedule.id)} />}
          />
        ))}
      </Loaded>
    </>
  )
}

function Inbox({ needs, problems, onOpenChat, onProblemsChanged }: StationData) {
  if (needs.length === 0 && problems.length === 0) return <Text type="supporting" color="secondary">Nothing is waiting for you.</Text>
  return (
    <>
      {needs.map((need, i) => (
        <Row key={`${need.botId}-${i}`} title={need.name} detail={need.summary} action={<Button label="Answer" size="sm" variant="primary" onClick={() => onOpenChat(need.botId)} />} />
      ))}
      {problems.length > 0 && <ProblemRows problems={problems} onChanged={onProblemsChanged} />}
    </>
  )
}

function Spend() {
  const state = useLoad(useCallback(async () => {
    const [today, month, limits] = await Promise.all([
      api.getUsage({ ...rangeDates('today'), group: 'bot' }),
      api.getUsage({ ...rangeDates('month'), group: 'bot' }),
      api.getUsageLimits().catch(() => null),
    ])
    return [{ today, month, limits }]
  }, []))
  const of = (cost: number, limit: number | null | undefined) => (limit == null ? money(cost) : `${money(cost)} of ${money(limit)}`)
  return (
    <Loaded state={state} empty="">
      {([report]) => (
        <>
          <Row title="Today" action={<Text weight="semibold">{of(report!.today.total.cost_usd, report!.limits?.daily_usd)}</Text>} />
          <Row title="This month" action={<Text weight="semibold">{of(report!.month.total.cost_usd, report!.limits?.monthly_usd)}</Text>} />
          {report!.today.data.map((row) => <Row key={row.key} title={row.label} detail="Today" action={<Text>{money(row.cost_usd)}</Text>} />)}
        </>
      )}
    </Loaded>
  )
}

function Files({ bots }: StationData) {
  const state = useLoad(useCallback(async () => {
    const chats = (await Promise.all(bots.map(async (bot) => {
      const page = await api.listSessions({ metadata: { bot_id: bot.id }, limit: CHATS_PER_BOT })
      return page.data.map((session) => ({ bot, session }))
    }))).flat()
    // A chat without a workspace has no files; it must not hide the others'.
    const lists = await Promise.all(chats.map(async ({ bot, session }) => {
      const list = await api.listSessionDeliverables(session.id).catch(() => null)
      return list === null ? [] : deliverableEntries(list).map((entry: SessionArtifactEntry) => ({ bot, file: toArtifact(session, entry) }))
    }))
    return lists.flat().sort((a, b) => b.file.updated_at.localeCompare(a.file.updated_at)).slice(0, 30)
  }, [bots]))
  return (
    <Loaded state={state} empty="Your bots have made no files yet.">
      {(rows) => rows.map(({ bot, file }) => (
        <Row key={`${file.session_id}-${file.id}`} title={file.name} detail={bot.name} action={<IconButton label="Download" tooltip="Download" icon={<Icon icon={ArrowDownTrayIcon} size="sm" />} size="sm" variant="ghost" href={artifactUrl(file, true)} />} />
      ))}
    </Loaded>
  )
}

function Replays({ bots }: StationData) {
  const state = useLoad(useCallback(async () => {
    // Only bots with a computer record; the others answer with an error or nothing.
    const lists = await Promise.all(bots.map((bot) => api.listBotReplays(bot.id).then((list) => list.data.map((replay) => ({ bot, replay })), () => [])))
    return lists.flat().sort((a, b) => b.replay.started_at - a.replay.started_at).slice(0, 30)
  }, [bots]))
  const [open, setOpen] = useState<{ botId: string; replay: BotReplay; steps: ReplayStep[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const play = async (botId: string, replay: BotReplay) => {
    setError(null)
    try {
      const steps = (await api.getReplaySteps(botId, replay.id)).data
      setOpen({ botId, replay, steps: [...steps].sort((a, b) => a.t - b.t) })
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not load that replay.')
    }
  }
  if (open) {
    return (
      <>
        <HStack><Button label="All replays" size="sm" variant="ghost" onClick={() => setOpen(null)} /></HStack>
        <ReplayPlayer videoUrl={api.replayVideoUrl(open.botId, open.replay.id)} steps={open.steps} title={open.replay.title} />
      </>
    )
  }
  return (
    <>
      {error && <Banner status="error" title={error} />}
      <Loaded state={state} empty="No recordings yet. Bots with a desktop record what they do.">
        {(rows) => rows.map(({ bot, replay }) => (
          <Row key={replay.id} title={replay.title} detail={`${bot.name} · ${new Date(replay.started_at * 1000).toLocaleString()}`} action={<IconButton label="Play" tooltip="Play" icon={<Icon icon={PlayIcon} size="sm" />} size="sm" variant="ghost" onClick={() => void play(bot.id, replay)} />} />
        ))}
      </Loaded>
    </>
  )
}

function Apps() {
  const { status } = useConnectionStatus(undefined)
  if (status === null) return <Spinner size="sm" aria-label="Loading" />
  if (status.connected === null) return <Text type="supporting" color="secondary">Connected apps cannot be checked right now.</Text>
  if (status.connected.length === 0) return <Text type="supporting" color="secondary">No apps are connected yet.</Text>
  return <>{status.connected.map((slug) => <Row key={slug} title={appName(slug)} media={<AppLogo slug={slug} name={appName(slug)} size={24} />} />)}</>
}

const PANELS: Record<StationKind, { title: string; href: string; more: string; body(data: StationData): ReactNode }> = {
  skills: { title: 'Skills', href: '/bots/apps', more: 'Manage', body: () => <Skills /> },
  schedule: { title: 'Schedule', href: '/bots/scheduled', more: 'All tasks', body: () => <Schedules /> },
  inbox: { title: 'Mailbox', href: '/bots', more: 'Overview', body: (data) => <Inbox {...data} /> },
  spend: { title: 'Spend', href: '/usage', more: 'Usage', body: () => <Spend /> },
  files: { title: 'Files', href: '/bots/files', more: 'All files', body: (data) => <Files {...data} /> },
  replays: { title: 'Replays', href: '/bots', more: 'Overview', body: (data) => <Replays {...data} /> },
  apps: { title: 'Connected apps', href: '/bots/apps', more: 'Connect more', body: () => <Apps /> },
}

export function StationPanel({ kind, data, onClose }: { kind: StationKind; data: StationData; onClose(): void }) {
  const panel = PANELS[kind]
  return (
    <OfficePanel label={panel.title} title={panel.title} extra={<Link href={panel.href}>{panel.more}</Link>} onClose={onClose}>
      <VStack gap={3} xstyle={styles.list}>{panel.body(data)}</VStack>
    </OfficePanel>
  )
}
