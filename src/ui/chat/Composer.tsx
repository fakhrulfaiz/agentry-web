'use client'

/**
 * Message composer, from astryx's full-featured `ChatComposer` template:
 * input (with the slash-command menu), then a footer row with attach, the
 * model and reasoning-effort menus, and send / stop. `slim` (a chat under way)
 * keeps only the input and send in the box and puts the rest, as plain text,
 * on a row under it.
 *
 * Multi-line; Enter sends, Shift+Enter adds a line. While a turn runs the send
 * button becomes Stop (typing and Enter still send, which steers the running
 * turn). The input is disabled while a send is in flight, and focus returns to
 * it afterwards.
 *
 * Settings: the model and effort menus are live when the caller passes their
 * change handlers (a new chat, and an open chat, where the next message
 * carries a change); without them they show the current values, disabled,
 * with `hint` as the reason. `efforts` narrows the effort choices.
 *
 * Attachments: the paperclip opens a file picker; files can also be dropped on
 * the composer or pasted (images). Each is staged at once (`useAttachments`)
 * and shown as a card above the input; Send is disabled while an upload is in
 * flight, and a failed upload must be removed first. Limits (25 MB, 10 files)
 * are checked before uploading. `onSend` receives the staged files as its
 * second argument, only when there are any.
 *
 * Slash menu: typing `/` at the start of the message opens a menu with up to
 * three groups, in this order: Commands (`dshCommands`, run on the backend
 * through `onRunCommand`, greyed out while a turn runs), App (`appHandlers`,
 * run in the web app) and Skills (`commands`, insert `/name `). Arrows, Enter,
 * Tab and Escape work as in any menu; a row that takes text inserts `/name `
 * and waits, one that does not runs at once. Without any entries there is no
 * menu, and `/x` is sent as text.
 *
 * Submit routing: a line naming a backend command runs it, one naming an app
 * command runs its handler, anything else (skills included) is a message.
 * A refused command (`AppCommandError`) is shown as a notice and the text stays.
 */
import { modelSelectorOptions } from '@/api/model-options'
import type { ModelOption } from '@/api/types'
import { Button } from '@astryxdesign/core/Button'
import { ChatComposer, ChatComposerDrawer, ChatComposerInput, type ChatComposerInputHandle, ChatSendButton, type ChatComposerTrigger } from '@astryxdesign/core/Chat'
import { BottomSheet } from '@astryxdesign/core/BottomSheet'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { Selector } from '@astryxdesign/core/Selector'
import { StackItem } from '@astryxdesign/core/Layout'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { useToast } from '@astryxdesign/core/Toast'
import { VStack } from '@astryxdesign/core/VStack'
import { CubeTransparentIcon, FolderIcon, LightBulbIcon, PaperClipIcon, PlusIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import type { AgentCommand, ReasoningEffort } from '@/api/types'
import { APP_COMMANDS, AppCommandError, parseSlashLine, type AppCommandHandlers } from '@/commands/app-commands'
import { isLongPaste, type UserFile } from '@/chat/attachments'
import { useCaptured } from '@/ui/shell/capture'
import { AttachmentCards, useAttachments } from './ComposerAttachments'
import { focusEditor } from './focus'
import { VoiceGlow } from './VoiceGlow'
import { VoiceInput } from './VoiceInput'
import { directRunProblem } from '@/coding/tools'
import { AgentUpdateBanner } from '@/ui/shared/AgentUpdateBanner'
import { ToolStatusBanner } from '@/ui/shared/ToolStatusBanner'
import { brainReason, codingTrigger, leadingCodingMention, leadingTool, ONLY_THIS_COMPUTER, type CodingMentionTool } from './coding-mention'
import { useBrainCommands } from '@/commands/brain-commands'
import { codingToolName } from '@/chat/delegation'
import { buildSlashItems, SKILL_GROUPS, slashSource, type SlashItemData } from './slash-menu'
import { DEFAULT_FOLDER } from '@/ui/shared/choose-folder'
import { brainName, isOutside, type Brain, type OutsideBrain } from '@/coding/brain'
import type { Harness } from '@/coding/tools'
import { BrainPickers } from '@/ui/agents/BrainPickers'
import { brainIcon } from '@/ui/agents/brain-options'
import { useIsPhone } from '@/ui/shell/use-is-phone'
import { usePhoneBox } from './use-phone-box'

/** Efforts offered; `auto` sends none (the agent's default). */
export type EffortChoice = 'auto' | Extract<ReasoningEffort, 'low' | 'medium' | 'high'>
const EFFORTS: { value: EffortChoice; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
]

export interface SlashCommand {
  name: string
  description?: string
  /** For skills: which `/` group it shows in (Built-in, Library, This agent). */
  kind?: 'builtin' | 'library' | 'private' | 'bundled'
}

/** The agent that Agentry runs as the chat's brain (null: Agentry's own loop). `model` null is its default. */
export interface ToolChoice { tool: string | null; model?: string | null; /** It answers in the chat itself: a message for it is sent like any other. */ inChat?: boolean; onChange(tool: string | null, model?: string | null): void }

export interface ComposerSettings {
  /** Offered models; `null` while loading. */
  models: ModelOption[] | null
  model: string
  /** Absent: the menu is disabled with `hint`. */
  onModelChange?(model: string): void
  /**
   * The external agents in the Brain menu: the one that answers (`value`, null: Agentry's own loop) and the names to show.
   * Without `onChange` they are not offered, only named. Its reasoning effort is its own.
   */
  outside?: { value: OutsideBrain | null; harnesses: readonly Harness[]; onChange?(brain: OutsideBrain | null): void }
  effort: EffortChoice
  onEffortChange?(effort: EffortChoice): void
  /** Efforts offered (default: all, Auto first). */
  efforts?: EffortChoice[]
  /** Why the menus without a change handler are disabled. */
  hint?: string
  /** Saved agents for the agent menu (new chats only); the menu is hidden without any. Built-in ones (with a description) lead it. */
  agents?: { id: string; name: string; builtIn?: boolean; description?: string }[]
  /** The chosen saved agent's id; `''` is the default agent. */
  agentId?: string
  onAgentChange?(id: string): void
  /** Environment choices for the environment menu (new chats only); without a choice it names none. */
  environments?: { id: string; name: string; group?: 'new' | 'folder'; description?: string }[]
  /** The chosen environment's id; `''` is no sandbox. */
  environmentId?: string
  /** Where the chat works when nothing is picked: its Project, by name, or in the desktop app the default folder. */
  home?: { id: string; name: string }
  onEnvironmentChange?(id: string): void
  /** The environment choices are still loading (the trigger shows a spinner, but stays usable). */
  environmentLoading?: boolean
}

/**
 * Who runs the chat and where (new chats only), in a row under the composer
 * so a long agent or sandbox name never crowds the input's footer; each menu
 * is capped and truncates its value. Renders nothing when neither menu has a
 * change handler; the environment menu stays available while its list loads.
 */
export function ContextMenus({ settings }: { settings: ComposerSettings }) {
  const { agents, agentId = '', onAgentChange, environments, environmentId = '', home, onEnvironmentChange, environmentLoading } = settings
  const hasAgents = agents && agents.length > 0 && onAgentChange
  // "No sandbox" is always selectable, even before the lists arrive.
  const hasEnvironments = environments && onEnvironmentChange
  if (!hasAgents && !hasEnvironments) return null
  return (
    <HStack gap={1} vAlign="center" wrap="wrap" data-testid="composer-context">
      {agents && agents.length > 0 && onAgentChange && (
        <Selector
          label="Agent"
          isLabelHidden
          size="sm"
          variant="ghost"
          startIcon={UserGroupIcon}
          containerXstyle={contextStyles.menu}
          options={[
            ...agents.filter((a) => a.builtIn).map((a) => ({ value: a.id, label: a.name, ...(a.description ? { description: a.description } : {}) })),
            { value: '', label: 'Default agent' },
            ...agents.filter((a) => !a.builtIn).map((a) => ({ value: a.id, label: a.name || 'Untitled agent' })),
          ]}
          value={agentId}
          onChange={onAgentChange}
        />
      )}
      {environments && onEnvironmentChange && (
        <Selector
          label="Runs in"
          isLabelHidden
          size="sm"
          variant="ghost"
          startIcon={home !== undefined && environmentId === home.id ? FolderIcon : CubeTransparentIcon}
          containerXstyle={contextStyles.menu}
          options={environmentOptions(environments, home)}
          // Nothing picked is not a place to name: the button then only says what it is for.
          renderValue={(option) => (option.value === '' && home?.id !== '' ? 'Sandbox' : option.label)}
          value={environmentId}
          onChange={onEnvironmentChange}
          isLoading={environmentLoading}
        />
      )}
    </HStack>
  )
}

const contextStyles = stylex.create({
  // Wide enough for a usual name; a longer one truncates instead of stretching the row.
  menu: { maxWidth: 280, minWidth: 0 },
})

/** The environment menu: where the chat works by itself, existing sandboxes, fresh ones for this chat, then (desktop app) folders. */
function environmentOptions(environments: NonNullable<ComposerSettings['environments']>, home: ComposerSettings['home']) {
  const option = (e: (typeof environments)[number]) => ({ value: e.id, label: e.name, ...(e.description ? { description: e.description } : {}) })
  const others = environments.filter((e) => e.id !== home?.id)
  const existing = others.filter((e) => e.group === undefined)
  const fresh = others.filter((e) => e.group === 'new')
  const folder = others.filter((e) => e.group === 'folder')
  return [
    ...(home === undefined ? [] : [{ value: home.id, label: home.name }]),
    ...(home === undefined || (home.id !== '' && home.id !== DEFAULT_FOLDER) ? [{ value: '', label: 'No sandbox' }] : []),
    ...(existing.length > 0 ? [{ type: 'section' as const, title: 'Your sandboxes', options: existing.map(option) }] : []),
    ...(fresh.length > 0 ? [{ type: 'section' as const, title: 'New sandbox for this chat', options: fresh.map(option) }] : []),
    ...(folder.length > 0 ? [{ type: 'section' as const, title: 'Your folders', options: folder.map(option) }] : []),
  ]
}

/** Right of the footer, beside the send button: the model and its reasoning effort. */
const menuStyles = stylex.create({
  plain: { minInlineSize: 0, marginInlineStart: 'auto' },
  phone: { flexShrink: 1, minInlineSize: 0, borderRadius: radiusVars['--radius-full'], borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'] },
})

function ModelMenus({ settings, isPlain = false, isSheet = false, hasShortNames = isPlain, tool }: { settings: ComposerSettings; isPlain?: boolean; /** As labelled fields, one under the other (a phone's sheet). */ isSheet?: boolean; /** Leave out the provider's prefix (the new-chat page has room for it). */ hasShortNames?: boolean; /** The agents Agentry runs (Claude Code), in the same Brain menu; `harnesses` is then everybody it lists. */ tool?: (ToolChoice & { harnesses: readonly Harness[] }) | undefined }) {
  const { models, model, onModelChange, effort, onEffortChange, efforts, hint, outside } = settings
  // A disabled menu still names its current value.
  const ownOptions = modelSelectorOptions(models ?? [], model, (id) => (hasShortNames ? id.slice(id.lastIndexOf('/') + 1) : id))
  const answering: Brain | null = tool?.tool != null ? { tool: tool.tool, model: tool.model ?? null } : outside?.value ?? null
  const effortHint = answering === null ? hint : `Not with ${brainName(answering, tool?.harnesses ?? outside?.harnesses ?? [])}`
  return (
    <>
      <BrainPickers
        look={isSheet ? 'field' : 'composer'}
        only={tool === undefined ? 'external' : undefined}
        value={answering}
        harnesses={tool?.harnesses ?? outside?.harnesses ?? []}
        own={{ model, options: ownOptions, isLoading: models === null && onModelChange !== undefined }}
        onChange={onModelChange === undefined ? undefined : (brain, ownModel) => {
          if (ownModel !== undefined) onModelChange(ownModel)
          else if (brain === null || isOutside(brain)) outside?.onChange?.(brain)
          else if (brain !== 'default') tool?.onChange(brain.tool, brain.model ?? null)
        }}
        disabledMessage={hint}
        isRoomy={isPlain}
      />
      <Selector
        label="Reasoning effort"
        {...(isSheet ? {} : { isLabelHidden: true, size: 'sm' as const, variant: 'ghost' as const })}
        startIcon={isPlain || isSheet ? undefined : LightBulbIcon}
        options={efforts ? EFFORTS.filter((e) => efforts.includes(e.value)) : EFFORTS}
        value={effort}
        onChange={(value) => onEffortChange?.(value as EffortChoice)}
        /* In a narrow message box the light bulb stands for the effort (`globals.css`). */
        {...(isPlain || isSheet ? {} : { renderValue: (option: { label?: string }) => <span data-composer-word="">{option.label}</span> })}
        isDisabled={!onEffortChange || answering !== null}
        disabledMessage={onEffortChange && answering === null ? undefined : effortHint}
      />
    </>
  )
}

/** A row of the sheet: what it is, then the control. */
function SheetRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <HStack gap={3} vAlign="center" hAlign="between">
      <Text weight="medium">{label}</Text>
      {children}
    </HStack>
  )
}

/** A phone's one button for the model, and the sheet it opens with every choice of this chat, named. */
function PhoneSettings({ label, icon, isOpen, onOpenChange, children }: { label: string; icon?: ReactNode; isOpen: boolean; onOpenChange(isOpen: boolean): void; children: ReactNode }) {
  return (
    <>
      <Button label={`Model and settings: ${label}`} variant="ghost" size="sm" icon={icon} onClick={() => onOpenChange(true)} aria-haspopup="dialog" xstyle={menuStyles.phone}>{label}</Button>
      <BottomSheet isOpen={isOpen} onOpenChange={onOpenChange} label="Model and settings" height="hug" padding={4}>
        <VStack gap={4} data-composer-sheet="">{children}</VStack>
      </BottomSheet>
    </>
  )
}

/** How long a send runs before Stop is offered. */
const SLOW_SEND_MS = 1_500
const NO_BACKEND: AgentCommand[] = []

export function Composer({
  onSend,
  onStop,
  onCancelSend,
  isRunning = false,
  extraTriggers,
  isDisabled = false,
  isLoading = false,
  placeholder: placeholderProp,
  settings,
  commands = [],
  dshCommands = [],
  appHandlers,
  onRunCommand,
  brainTool,
  initialValue = '',
  status,
  autoFocus = false,
  density = 'balanced',
  extraActions,
  modeControl,
  slim: slimProp = false,
  tucked = false,
  canAttach = true,
  coding,
  quote,
}: {
  /** Resolves when the message was accepted; a rejection keeps the text in the composer. */
  onSend(text: string, files?: UserFile[]): Promise<void>
  onStop?(): void
  /** Stop was pressed while a message was still being sent: cancel the request (the text comes back by itself). */
  onCancelSend?(): void
  isRunning?: boolean
  /** Extra `@`-style triggers, for example the bot picker in a bot chat. */
  extraTriggers?: ChatComposerTrigger[]
  isDisabled?: boolean
  /** The chat is not read yet: a message can be written and sent, and goes out once it is. */
  isLoading?: boolean
  placeholder?: string
  settings?: ComposerSettings
  /** Skills for the `/` menu's Skills group (none until Agentry lists them). */
  commands?: SlashCommand[]
  /** Backend commands for the Commands group. */
  dshCommands?: AgentCommand[]
  /** The agent that is the brain here, for its own commands in the `/` menu (default: the one in `coding.brain`). */
  brainTool?: string | null
  /** App commands this page can run; others are not offered. */
  appHandlers?: AppCommandHandlers
  /** Runs a backend command (`input` is the text after the name); a rejection keeps the text. */
  onRunCommand?(name: string, input: string): Promise<void>
  /** Text the composer starts with (read once, on mount). */
  initialValue?: string
  status?: { type: 'error' | 'warning'; message?: string }
  autoFocus?: boolean
  /** `compact` keeps bot rooms short; `spacious` makes the input taller (the new-chat page). */
  density?: 'compact' | 'balanced' | 'spacious'
  /** Extra controls after Attach in the footer (the open chat's Helpers button). */
  extraActions?: ReactNode
  /** How the chat asks before acting; sits with the model in `slim`, else after `extraActions`. */
  modeControl?: ReactNode
  /** The layout of a chat under way: input and send in one line, plain controls below. */
  slim?: boolean
  /** For a composer floating over content: no box of its own (what holds it is the box). */
  tucked?: boolean
  /** Off where what it sends to takes words only (a bot): no Attach, and dropped or pasted files are left alone. */
  canAttach?: boolean
  /** Something picked elsewhere on the page: a removable chip, added under the next message as `text`. */
  quote?: { label: string; text: string; onRemove(): void } | null
  /**
   * Coding tools in the `@` menu. With `run`, a message that starts with a tool and a task goes straight to it (the text
   * clears only once the API accepted it; a refusal keeps it). Without `run` (a bot chat) the message is sent as usual
   * and the API recognises the mention; the menu then offers only the plain entry.
   */
  coding?: {
    tools: CodingMentionTool[]
    botHandles?: string[]
    /** The bot picker to merge into the same `@` menu, bots first. */
    lead?: ChatComposerTrigger | null
    /** `asBrain`: the message named no tool and went to the chat's brain, so the run is the chat's own reply. */
    run?(toolId: string, task: string, newSession: boolean, asBrain: boolean): Promise<void>
    /** The chat's brain: with a tool chosen, a message that names no tool goes to it (but not a `/` command of Agentry itself). `model` is the one chosen with that brain. */
    brain?: ToolChoice
  }
}) {
  const toast = useToast()
  // On a phone every chat has the same box: one line until it is used. Over a canvas it is opened on purpose, so it is open.
  const isPhone = useIsPhone() && !tucked
  const slim = slimProp && !isPhone
  const placeholder = placeholderProp ?? (slimProp ? 'Reply…' : 'Message Agentry…')
  const [value, setValue] = useState(initialValue)
  const [sending, setSending] = useState(false)
  // Stop is offered once a send is slow (not at once: a double click on Send would take the message back).
  const [slowSend, setSlowSend] = useState(false)
  useEffect(() => {
    if (!sending) return setSlowSend(false)
    const timer = setTimeout(() => setSlowSend(true), SLOW_SEND_MS)
    return () => clearTimeout(timer)
  }, [sending])
  const takeBack = useRef<(() => void) | null>(null)
  // A message sent while the chat still loads waits for it: until then nobody knows who answers here.
  const release = useRef<(() => void) | null>(null)
  useEffect(() => { if (!isLoading) release.current?.() }, [isLoading])
  const root = useRef<HTMLDivElement | null>(null)
  const editor = useRef<ChatComposerInputHandle | null>(null)
  // A phone's keyboard comes up when the person asks for it, not with the page or after each message.
  const refocus = useRef(autoFocus && !isPhone)
  const attachments = useAttachments()
  useCaptured(canAttach && !isDisabled, attachments.add)
  const picker = useRef<HTMLInputElement | null>(null)
  const [dragging, setDragging] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  // The tool and whether "New session" was picked from the `@` menu, until the message is sent.
  const picked = useRef<{ tool: string; newSession: boolean } | null>(null)

  // Focus goes to the editor once it is editable (a new chat's waits for the models), never to a button.
  useEffect(() => {
    if (!sending && !isDisabled && refocus.current && focusEditor(root.current)) refocus.current = false
  }, [sending, isDisabled])

  // The recording's controls take the menus' place: a phone has no room for both.
  const [recording, setRecording] = useState(false)
  const loudness = useRef(0)
  const box = usePhoneBox(root, isPhone, value.trim() !== '' || attachments.items.length > 0 || quote != null || recording || sending)

  const submitRef = useRef<(text: string) => Promise<void>>(async () => {})
  const deliverRef = useRef<(text: string) => Promise<void>>(async () => {})
  const app = useMemo(() => APP_COMMANDS.filter((c) => appHandlers?.[c.name]), [appHandlers])
  const commandTool = brainTool ?? coding?.brain?.tool ?? null
  const brainCommands = useBrainCommands(commandTool)
  // Agentry's own `/compact` and the like work on its copy of the chat; a brain keeps its own, so there they are the brain's.
  const backend = useMemo(() => (onRunCommand === undefined ? NO_BACKEND : commandTool === null ? dshCommands : dshCommands.filter((c) => c.name === 'export' && coding?.brain?.inChat === true)), [onRunCommand, commandTool, dshCommands, coding?.brain?.inChat])
  const slash = useMemo<ChatComposerTrigger | null>(() => {
    const items = buildSlashItems({ commands: backend, app, skills: commands, brain: commandTool === null ? undefined : { name: codingToolName(commandTool), commands: brainCommands }, busy: isRunning })
    if (items.length === 0) return null
    return {
      character: '/',
      searchSource: slashSource(items),
      menuLabel: 'Commands',
      emptySearchText: 'No matching command',
      renderItem: (item) => {
        const data = item.auxiliaryData as SlashItemData
        return (
          <HStack gap={2} vAlign="center" hAlign="between" width="100%">
            <VStack>
              <Text type={data.disabled ? 'supporting' : undefined}>/{item.label}</Text>
              {(data.description || data.disabled) && (
                <Text type="supporting" maxLines={1}>{data.disabled ? 'Available when the turn finishes' : data.description}</Text>
              )}
            </VStack>
            {data.hint && <Text type="supporting">{data.hint}</Text>}
          </HStack>
        )
      },
      onSelect: (item) => {
        const data = item.auxiliaryData as SlashItemData
        // A row that needs no text runs at once; a skill or a row with a hint waits for the rest of the line.
        if (!SKILL_GROUPS.has(data.group) && !data.hint && !data.disabled) {
          void submitRef.current(`/${data.name}`)
          return ''
        }
        return `/${data.name} `
      },
    }
  }, [commands, backend, app, commandTool, brainCommands, isRunning])
  // Only at the start of the message: a `/` later in the text is just text.
  const codingMenu = useMemo(
    () => (coding === undefined ? null : codingTrigger({ tools: coding.tools, lead: coding.lead ?? null, plain: coding.run === undefined, onPick: (tool, newSession) => { picked.current = { tool: tool.id, newSession } } })),
    [coding],
  )
  const triggerList = [...(codingMenu !== null && (value === '' || !value.startsWith('/')) ? [codingMenu] : []), ...(slash && (value === '' || value.startsWith('/')) ? [slash] : []), ...(extraTriggers ?? [])]
  const triggers = triggerList.length > 0 ? triggerList : undefined

  /** Opens the model or effort menu by clicking its trigger. */
  const openMenu = (menu: 'model' | 'effort'): boolean => {
    if (isPhone) { setSheetOpen(true); return true }
    const trigger = root.current?.querySelector<HTMLElement>(`[aria-label="${menu === 'model' ? 'Model' : 'Reasoning effort'}"]:not([disabled])`)
    trigger?.click()
    return trigger != null
  }

  /** Routes a slash line to the backend or an app handler. Returns false when the line is a message. */
  async function runSlash(text: string): Promise<boolean> {
    const parsed = parseSlashLine(text)
    if (!parsed) return false
    if (onRunCommand && backend.some((c) => c.name === parsed.name)) {
      if (isRunning) throw new AppCommandError('Wait for the current turn to finish')
      await onRunCommand(parsed.name, parsed.arg)
      return true
    }
    const handler = appHandlers?.[parsed.name as keyof AppCommandHandlers]
    if (!handler || !app.some((c) => c.name === parsed.name)) return false
    const notice = await handler(parsed.arg, { openMenu })
    if (notice) toast({ type: 'info', body: notice })
    return true
  }

  async function submit(text: string) {
    if (sending || isDisabled || !text.trim()) return
    if (attachments.uploading || attachments.failed) {
      // ChatComposer clears the text after `onSubmit` returns; put it back once it has.
      await Promise.resolve()
      setValue(text)
      return
    }
    setSending(true)
    // The composer never waits on a send it cannot end: Stop gives the text back whatever the request does.
    const takenBack = new Promise<never>((_resolve, reject) => {
      takeBack.current = () => reject(new Error('taken back'))
    })
    try {
      if (isLoading) {
        await Promise.race([new Promise<void>((resolve) => { release.current = resolve }), takenBack])
        // As the box is now, not as it was when Send was pressed.
        await Promise.race([deliverRef.current(text), takenBack])
      } else await Promise.race([deliver(text), takenBack])
      attachments.clear()
      picked.current = null
      setValue('')
      if (isPhone) { (document.activeElement as HTMLElement | null)?.blur(); box.close() }
    } catch (error) {
      if (error instanceof AppCommandError) toast({ type: 'error', body: error.message })
      // Otherwise the caller shows the error; either way the text comes back so it can be sent again.
      setValue(text)
    } finally {
      takeBack.current = null
      release.current = null
      refocus.current = !isPhone
      setSending(false)
    }
  }

  /** Whether Agentry itself does this `/` line. Any other goes where a message goes: a skill, or a command of the brain. */
  const isOwnCommand = (text: string): boolean => {
    const name = parseSlashLine(text)?.name
    return name !== undefined && (backend.some((c) => c.name === name) || app.some((c) => c.name === name))
  }

  /** Sends `text` where it belongs: a coding tool, a slash command, or the chat. */
  async function deliver(text: string): Promise<void> {
    const files = attachments.files()
    // The list of agents can still be loading; the brain that is set gets the message all the same, never another model.
    const brainTool = coding?.brain?.tool == null || coding.brain.inChat === true ? undefined : (coding.tools.find((candidate) => candidate.id === coding.brain!.tool) ?? { id: coding.brain.tool, name: coding.brain.tool, hasSession: false, model: null })
    const named = coding?.run === undefined ? undefined : leadingCodingMention(text, coding.tools, coding.botHandles)
    const direct = coding?.run === undefined ? undefined : named ?? (brainTool === undefined || isOwnCommand(text) ? undefined : { tool: brainTool, task: text.trim() })
    if (direct !== undefined && coding?.run !== undefined) {
      const reason = named === undefined ? brainReason(direct.tool) : direct.tool.reason
      if (reason !== undefined) throw new AppCommandError(`${direct.tool.name}: ${reason}`)
      if (files.length > 0) throw new AppCommandError('Attachments cannot go to a connected agent. Remove them to send.')
      const choice = picked.current
      try {
        await coding.run(direct.tool.id, direct.task, choice?.tool === direct.tool.id && choice.newSession, named === undefined)
      } catch (error) {
        throw error instanceof AppCommandError ? error : new AppCommandError(directRunProblem(error))
      }
      return
    }
    if (!(await runSlash(text))) {
      const message = quote ? `${text}\n\n${quote.text}` : text
      await (files.length > 0 ? onSend(message, files) : onSend(message))
      quote?.onRemove()
    }
  }
  submitRef.current = submit
  deliverRef.current = deliver

  const brainActive = coding?.run === undefined || coding.brain?.tool == null ? undefined : coding.tools.find((candidate) => candidate.id === coding.brain!.tool && brainReason(candidate) === undefined)
  const leading = coding?.run === undefined ? undefined : leadingTool(value, coding.tools, coding.botHandles) ?? brainActive
  // While a coding tool leads the message, the model button shows that tool's model.
  const { onModelChange: _model, onEffortChange: _effort, ...fixedSettings } = settings ?? ({} as ComposerSettings)
  // A brain that is not ready still names its own model, never one of Agentry's.
  const shownTool = leading ?? coding?.tools.find((candidate) => candidate.id === coding.brain?.tool)
  const shownModel = (shownTool?.id === coding?.brain?.tool ? coding?.brain?.model : undefined) ?? shownTool?.model ?? `${shownTool?.name} default`
  // A new chat has one Brain menu for everybody who can answer; a chat that runs only changes between Agentry and the agents it runs.
  const oneMenu = settings?.outside?.onChange !== undefined && coding?.brain !== undefined ? coding.brain : undefined
  const toolSettings: ComposerSettings | undefined = settings && shownTool !== undefined && (oneMenu === undefined || shownTool.id !== oneMenu.tool)
    ? { ...fixedSettings, models: [{ id: shownModel, available: true }], model: shownModel, hint: 'Set under Plugins, Connect agents' }
    : undefined
  const toolNotice = leading?.notice
  const stopShown = sending ? slowSend : isRunning && !value.trim() && onStop !== undefined
  const cancelSending = () => {
    onCancelSend?.()
    takeBack.current?.()
  }
  const hasFiles = (event: DragEvent<HTMLElement>) => Array.from(event.dataTransfer.types).includes('Files')

  /** Spoken words go in at the caret, a space away from the word before it. */
  const addWords = (words: string) => {
    const caret = window.getSelection()
    const inEditor = caret?.anchorNode?.nodeType === Node.TEXT_NODE && (caret.anchorNode.parentElement?.closest('[contenteditable="true"]') ?? null) !== null && root.current?.contains(caret.anchorNode) === true
    const before = inEditor ? caret.anchorNode!.textContent!.slice(0, caret.anchorOffset) : value
    editor.current?.insertText(before === '' || /\s$/.test(before) ? words : ` ${words}`)
  }
  // A connected agent that answers beside the chat takes words only.
  const goesToAgent = coding?.run !== undefined && coding.brain?.tool != null && coding.brain.inChat !== true
  const speak = <VoiceInput onWords={addWords} onRecording={setRecording} level={loudness} isDisabled={isDisabled || sending} />

  const attach = canAttach && <Button label="Attach files" variant="ghost" size="sm" icon={<Icon icon={slim || isPhone ? PlusIcon : PaperClipIcon} />} isIconOnly onClick={() => picker.current?.click()} />
  // The chosen one stays, so the chat can always go back to Agentry.
  const brainChoices = coding?.run === undefined || coding.brain === undefined ? [] : coding.tools.filter((tool) => brainReason(tool) === undefined || tool.id === coding.brain!.tool)
  // One that works only on the person's own computer is no choice here; one that is not ready says why.
  const offered = oneMenu === undefined ? undefined : (settings!.outside!.harnesses).flatMap((entry) => {
    if (entry.kind !== 'coding') return [entry]
    const here = coding!.tools.find((candidate) => entry.id === `coding:${candidate.id}`)
    if (here === undefined || (here.reason === ONLY_THIS_COMPUTER && here.id !== oneMenu.tool)) return []
    return [brainReason(here) === undefined ? entry : { ...entry, available: false, reason: here.reason }]
  })
  const brainMenu = oneMenu === undefined && coding?.brain !== undefined && brainChoices.length > 0
    ? <Selector label="Brain" isLabelHidden size="sm" variant="ghost" value={coding.brain.tool !== null && brainChoices.some((tool) => tool.id === coding.brain!.tool) ? coding.brain.tool : ''} onChange={(next) => coding.brain!.onChange(next === null || next === '' ? null : next)} options={[{ value: '', label: 'Agentry', icon: brainIcon(null) }, ...brainChoices.map((tool) => ({ value: tool.id, label: tool.name, icon: brainIcon({ tool: tool.id }, tool.name) }))]} renderValue={(option: { label?: string }) => <HStack gap={1.5} vAlign="center" as="span">{brainIcon(shownTool === undefined ? null : { tool: shownTool.id }, option.label)}<span data-composer-brain="">{option.label}</span></HStack>} />
    : null
  const menuTool = toolSettings === undefined && oneMenu !== undefined ? { ...oneMenu, harnesses: offered ?? [] } : undefined
  const menus = settings ? <ModelMenus settings={toolSettings ?? settings} tool={menuTool} isPlain={slim} hasShortNames={density !== 'spacious'} /> : null

  // What the phone's one button says: who answers, or the model and how hard it thinks.
  const answering = settings?.outside?.value ?? null
  const shownEffort = settings?.onEffortChange !== undefined && toolSettings === undefined && settings.effort !== 'auto' ? EFFORTS.find((effort) => effort.value === settings.effort)?.label : undefined
  const phoneLabel = shownTool !== undefined ? shownTool.name : answering !== null ? brainName(answering, settings?.outside?.harnesses ?? []) : [settings?.model.slice(settings.model.lastIndexOf('/') + 1) || 'Model', shownEffort].filter(Boolean).join(' · ')
  const phoneSettings = isPhone && (settings || brainMenu) ? (
    <PhoneSettings label={phoneLabel} icon={shownTool !== undefined ? brainIcon({ tool: shownTool.id }, shownTool.name) : answering !== null ? brainIcon(answering, phoneLabel) : undefined} isOpen={sheetOpen} onOpenChange={setSheetOpen}>
      {brainMenu && <SheetRow label="Who answers">{brainMenu}</SheetRow>}
      {settings && <ModelMenus settings={toolSettings ?? settings} tool={menuTool} isSheet hasShortNames />}
      {modeControl && <SheetRow label="Asks before it acts">{modeControl}</SheetRow>}
    </PhoneSettings>
  ) : null

  const controls = (attach || extraActions || brainMenu || menus || modeControl) && (
      <HStack gap={2} hAlign="between" vAlign="center" data-composer-controls="">
        <HStack gap={1} vAlign="center">{attach}{extraActions}</HStack>
        <HStack gap={1} vAlign="center" xstyle={menuStyles.plain}>{brainMenu}{menus}{modeControl}</HStack>
      </HStack>
  )

  return (
    <div
      onDragOver={(event) => {
        if (!canAttach || !hasFiles(event)) return
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(event) => {
        if (!canAttach || !hasFiles(event)) return
        event.preventDefault()
        setDragging(false)
        attachments.add(Array.from(event.dataTransfer.files))
      }}
      onPaste={(event) => {
        const files = Array.from(event.clipboardData.files)
        if (!canAttach || files.length === 0) return
        event.preventDefault()
        attachments.add(files)
      }}
      data-dragging={dragging || undefined}
      data-tall={(density === 'spacious' && !isPhone) || undefined}
      data-slim={slim || undefined}
      data-phone-box={isPhone ? (box.isOpen ? 'open' : 'closed') : undefined}
      data-tucked={tucked || undefined}
      style={dragging ? { outline: '2px dashed var(--color-accent)', outlineOffset: 2, borderRadius: 16 } : undefined}
    >
    <input
      ref={picker}
      type="file"
      multiple
      hidden
      data-testid="attach-input"
      onChange={(event) => {
        attachments.add(Array.from(event.target.files ?? []))
        event.target.value = ''
      }}
    />
    {leading !== undefined && toolNotice !== undefined && <ToolStatusBanner id={leading.id} name={leading.name} notice={toolNotice} />}
    {leading !== undefined && toolNotice === undefined && <AgentUpdateBanner key={leading.id} id={leading.id} name={leading.name} isHere={leading.isHere === true} program={leading.program} />}
    <ChatComposer
      ref={root}
      value={value}
      onChange={(next) => {
        // "New session" belongs to the `@tool` the menu inserted: gone once the text no longer starts with it.
        if (picked.current !== null && coding !== undefined && leadingTool(next, coding.tools, coding.botHandles)?.id !== picked.current.tool) picked.current = null
        setValue(next)
      }}
      onSubmit={(text) => void submit(text)}
      onStop={sending ? cancelSending : onStop}
      isStopShown={stopShown}
      isDisabled={isDisabled || sending}
      placeholder={placeholder}
      density={isPhone ? 'compact' : density}
      input={<ChatComposerInput handleRef={editor} triggers={triggers} onPaste={(_event, text) => canAttach && !goesToAgent && isLongPaste(text) && attachments.addPasted(text)} maxRows={density === 'spacious' && !isPhone ? 14 : undefined} />}
      drawer={
        attachments.items.length > 0 || quote ? (
          <ChatComposerDrawer>
            {quote && <HStack><Token size="sm" label={quote.label} onRemove={quote.onRemove} /></HStack>}
            {attachments.items.length > 0 && <AttachmentCards attachments={attachments} onText={(text) => editor.current?.insertText(text)} />}
          </ChatComposerDrawer>
        ) : undefined
      }
      sendButton={!box.isOpen && !stopShown ? <></> : <ChatSendButton isDisabled={attachments.uploading && !stopShown ? true : undefined} />}
      footerActions={slim ? undefined : <HStack gap={1} vAlign="center" wrap="nowrap" data-composer-lead="">{attach}{box.isOpen && extraActions}{isPhone ? box.isOpen && phoneSettings : modeControl}</HStack>}
      sendActions={slim ? speak : <HStack gap={1} vAlign="center" wrap="nowrap" data-composer-tail="">{recording || isPhone ? null : <>{brainMenu}{menus}</>}{speak}</HStack>}
      status={attachments.error ? { type: 'error', message: attachments.error } : attachments.failed ? { type: 'error', message: 'Remove the failed upload to send.' } : status}
    />
    {recording && root.current && <VoiceGlow target={root.current} level={loudness} />}
    {slim && controls}
    </div>
  )
}
