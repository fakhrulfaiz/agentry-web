'use client'

/**
 * Settings, General, desktop app only: this computer's bots go to a server that is home. What goes and what has to be set
 * up again is said first; the copy rests on the server until the person has seen its list. The app itself does the work
 * (`desktop/move.mjs`), so the page only asks and shows.
 */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useCallback, useEffect, useState } from 'react'
import { formatBytes } from '@/chat/attachments'
import { desktopCall } from '@/ui/shared/choose-folder'
import { FormDialog } from '@/ui/shared/FormDialog'
import { SettingRow } from '@/ui/shared/SettingList'

export interface MoveSummary {
  bots: { name: string; new_name?: string }[]
  chats: number
  schedules: { title: string; active: boolean }[]
  models: { name: string; model: string }[]
  servers: string[]
}
export interface MoveState {
  phase: 'none' | 'copying' | 'ready' | 'starting' | 'moved' | 'leftover'
  server: string
  at: number
  progress: { sent: number; total: number } | null
  summary: MoveSummary | null
  problem: string
}
interface Preview {
  bots: string[]
  goes: { bots: number; chats: number; agents: number; projects: number; skills: number; schedules: number; bytes: number }
  stays: { keys: string[]; servers: string[]; channels: string[]; addons: string[]; sandboxes: number; folders: string[] }
  running: number
}
type Answer = { ok?: true; error?: string } | undefined

const LOOK_MS = 700
const some = (n: number, one: string, many = `${one}s`): string[] => (n === 0 ? [] : [`${String(n)} ${n === 1 ? one : many}`])

/** What goes, in one line. */
export function goesWords({ goes, bots }: Pick<Preview, 'goes' | 'bots'>): string {
  const parts = [...(bots.length > 0 && bots.length < 4 ? [bots.join(', ')] : some(goes.bots, 'bot')), ...some(goes.chats, 'chat'), ...some(goes.agents, 'agent'), ...some(goes.projects, 'project'), ...some(goes.skills, 'skill'), ...some(goes.schedules, 'schedule'), ...(goes.bytes > 0 ? [formatBytes(goes.bytes)] : [])]
  return parts.join(' · ')
}

/** What has to be set up again on the server, one line each. */
export function staysWords(stays: Preview['stays']): string[] {
  const list = (label: string, names: string[]) => (names.length === 0 ? [] : [`${label}: ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${String(names.length - 5)} more` : ''}`])
  return [
    ...list('Keys', stays.keys), ...list('Channels', stays.channels), ...list('MCP servers', stays.servers), ...list('Add-ons', stays.addons),
    ...some(stays.sandboxes, 'sandbox', 'sandboxes'), ...list('Folders', stays.folders), 'Kanban cards and workflows',
  ]
}

/** From "what goes" to "start them there". `leave` is offered where home is being changed. */
export function MoveBotsDialog({ server, name, state, onLook, onClose, leave }: { server: string; name: string; state: MoveState; onLook(): Promise<void>; onClose(): void; leave?: () => void }) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { phase, progress, summary } = state
  const started = phase === 'copying' || phase === 'ready' || phase === 'starting'
  useEffect(() => {
    if (started) return
    let alive = true
    void desktopCall<Preview & { error?: string }>('move-preview', server).catch(() => undefined).then((answer) => {
      if (!alive) return
      if (answer?.goes === undefined) setProblem(answer?.error ?? 'Could not look at this computer\'s bots.')
      else setPreview(answer)
    })
    return () => { alive = false }
  }, [server, started])
  useEffect(() => {
    if (phase !== 'copying') return
    const timer = setInterval(() => void onLook(), LOOK_MS)
    return () => { clearInterval(timer) }
  }, [phase, onLook])

  const run = useCallback(async (call: string, arg?: unknown) => {
    setBusy(true); setProblem(null)
    const working = desktopCall<Answer>(call, arg).catch(() => undefined)
    await onLook()
    const answer = await working
    if (answer?.ok !== true) setProblem(answer?.error ?? 'That did not work.')
    await onLook()
    setBusy(false)
    return answer?.ok === true
  }, [onLook])

  if (phase === 'copying') {
    const share = progress === null || progress.total === 0 ? undefined : Math.min(99, Math.round((progress.sent / progress.total) * 100))
    return (
      <FormDialog isOpen onClose={() => undefined} isBusy title={`Copying to ${name}`} hideCancel action={{ label: 'Stop', onClick: () => void desktopCall('move-cancel') }}>
        <ProgressBar label="Copied" value={share ?? 0} max={100} isIndeterminate={share === undefined} />
      </FormDialog>
    )
  }
  if (phase === 'ready' || phase === 'starting') {
    return (
      <FormDialog
        isOpen onClose={onClose} isBusy={busy} title={`Ready on ${name}`}
        cancel={phase === 'ready' ? { label: 'Do not move', onClick: () => void run('move-cancel').then((ok) => { if (ok) onClose() }) } : { label: 'Close', onClick: onClose }}
        action={{ label: `Start on ${name}`, isLoading: busy, onClick: () => void run('move-start') }}
      >
        {problem !== null && <Banner status="warning" title={problem} />}
        {summary !== null && (
          <VStack gap={2}>
            {summary.bots.map((bot) => <Text key={bot.new_name ?? bot.name}>{bot.new_name === undefined ? bot.name : `${bot.name}, now ${bot.new_name}`}</Text>)}
            <Text color="secondary">{[...some(summary.chats, 'chat'), ...some(summary.schedules.length, 'schedule')].join(' · ')}</Text>
            {summary.models.map((one) => <Banner key={`${one.name} ${one.model}`} status="warning" title={`${one.name} needs ${one.model}, which ${name} does not have`} />)}
            {summary.servers.length > 0 && <Banner status="warning" title={`Connect MCP servers again for ${summary.servers.join(', ')}`} />}
          </VStack>
        )}
      </FormDialog>
    )
  }
  const nothing = preview !== null && goesWords(preview) === ''
  return (
    <FormDialog
      isOpen onClose={onClose} isBusy={busy} title={leave === undefined ? `Move your bots to ${name}` : `Make ${name} your home?`}
      subtitle="The bots on this computer stop. Nothing is deleted here."
      cancel={leave === undefined ? undefined : { label: 'Leave them here', onClick: leave }}
      action={{ label: 'Move my bots', isLoading: busy, isDisabled: preview === null || nothing || preview.running > 0, onClick: () => void run('move-copy', server) }}
    >
      {(problem ?? state.problem) !== '' && (problem !== null || state.problem !== '') && <Banner status="warning" title={problem ?? state.problem} />}
      {preview === null && problem === null && <Spinner aria-label="Looking at your bots" />}
      {preview !== null && preview.running > 0 && <Banner status="warning" title={`${some(preview.running, 'chat').join('')} still working or waiting for you. Finish or stop first.`} />}
      {nothing && <Text>There is nothing to move.</Text>}
      {preview !== null && !nothing && (
        <>
          <VStack gap={1}><Text weight="semibold">Moves</Text><Text>{goesWords(preview)}</Text></VStack>
          <VStack gap={1}><Text weight="semibold">Set up again on {name}</Text>{staysWords(preview.stays).map((line) => <Text key={line}>{line}</Text>)}</VStack>
        </>
      )}
    </FormDialog>
  )
}

/** The row under Home: a move that can be made, went on hold, or can be undone. */
export function MoveBotsRow({ home, name, hasLocal, state, onLook }: { home: string; name: string; hasLocal: boolean; state: MoveState; onLook(): Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [undo, setUndo] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const { phase } = state
  const canUndo = phase === 'moved' || phase === 'starting'
  if (phase !== 'moved' && !canUndo && phase !== 'ready' && phase !== 'copying' && (home === 'local' || !hasLocal)) return null
  const server = state.server || name
  return (
    <>
      {problem !== null && <Banner status="warning" title={problem} />}
      <SettingRow
        title={phase === 'moved' ? `Bots moved to ${server}` : 'Bots of this computer'}
        description={phase === 'moved' ? new Date(state.at).toLocaleDateString() : phase === 'ready' ? `Copied to ${server}, not started` : phase === 'starting' ? `Not started on ${server} yet` : undefined}
        control={canUndo && phase === 'moved'
          ? <Button label="Undo" size="sm" isLoading={busy} onClick={() => setUndo(true)} />
          : <Button label={phase === 'none' || phase === 'leftover' ? `Move to ${name}` : 'Continue'} size="sm" onClick={() => setOpen(true)} />}
      />
      {open && <MoveBotsDialog server={home} name={phase === 'none' || phase === 'leftover' ? name : server} state={state} onLook={onLook} onClose={() => setOpen(false)} />}
      <AlertDialog
        isOpen={undo} onOpenChange={setUndo} title="Bring your bots back to this computer?" actionLabel="Bring them back" actionVariant="primary"
        description={`The ones on ${server} are paused, and this computer is your home again. Chats that are newer than the move stay on ${server}.`}
        onAction={() => {
          setUndo(false); setBusy(true); setProblem(null)
          void desktopCall<Answer>('move-undo').catch(() => undefined).then(async (answer) => { if (answer?.ok !== true) setProblem(answer?.error ?? 'That did not work.'); await onLook(); setBusy(false) })
        }}
      />
    </>
  )
}
