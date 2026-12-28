'use client'

/**
 * One conversation view (`MessageView`) as a chat row: user bubble (right, see `UserMessage`),
 * assistant Markdown (full width, streamed), reasoning, tool, delegation,
 * approval / question, or notice.
 */
import { ChatMessage, ChatMessageBubble } from '@astryxdesign/core/Chat'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { Text } from '@astryxdesign/core/Text'
import { CheckCircleIcon } from '@heroicons/react/16/solid'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useContext, type ReactNode } from 'react'
import type { LiveCall, MessageView } from '@/chat/reducer'
import type { ActionAnswer } from '@/chat/use-conversation'
import { brainAppId, editedAppOf, isMiniApp, buildingTitle, miniAppOf, parsePartialApp, SHOW_APP } from '@/chat/mini-app'
import { isPublishSite, publishResultOf } from '@/chat/publish-site'
import { AppBuilding, ChatApp, ReplacedApps } from './AppCard'
import { PublishCard } from './PublishCard'
import { ApprovalCard } from './ApprovalCard'
import { ReplyActions } from '@/ui/shared/ReplyActions'
import { BrainApp } from './BrainApp'
import { BrainReply } from './BrainReply'
import { CommandResult } from './CommandResult'
import { appLabel } from './ConnectCard'
import { AppLogo } from '@/ui/shared/AppLogo'
import { Markdown } from './Markdown'
import { Notice } from './Notice'
import { QuestionCard } from './QuestionCard'
import { ReasoningBlock } from './ReasoningBlock'
import { SubagentCard } from './SubagentCard'
import { ToolCard, ToolRows } from './ToolCard'
import { UserMessage, type Rewinding } from './UserMessage'
import { usePrefersReducedMotion } from './use-reduced-motion'

const styles = stylex.create({
  // A row revealed from the trajectory, briefly.
  highlight: { backgroundColor: colorVars['--color-accent-muted'], borderRadius: radiusVars['--radius-container'] },
})

/**
 * Consecutive tool calls as one tight list in a single row, instead of one chat row each (each row brings the
 * message list's full gap, which made a run of quick lookups take a screen). Other views go through `row`.
 */
export function renderRows(views: readonly MessageView[], row: (view: MessageView) => ReactNode): ReactNode[] {
  const out: ReactNode[] = []
  let run: Extract<MessageView, { kind: 'tool' }>[] = []
  const flush = () => {
    if (run.length === 1) out.push(row(run[0]!))
    else if (run.length > 1) {
      const first = run[0]!
      out.push(
        <AssistantRow key={`tools-${first.id}`}>
          <ToolRows>{run.map((view) => <ToolCard key={view.id} view={view} anchor={view.id} />)}</ToolRows>
        </AssistantRow>,
      )
    }
    run = []
  }
  for (const view of views) {
    // A mini app is a card of its own, never one line of a run of tool calls.
    if (view.kind === 'tool' && !isMiniApp(view) && brainAppId(view) === undefined && !isCardEdit(view)) run.push(view)
    else {
      flush()
      out.push(row(view))
    }
  }
  flush()
  return out
}

/** A finished `edit_app` / `edit_cells` call on an app that opens in the canvas. */
const isCardEdit = (view: MessageView): boolean => {
  const app = editedAppOf(view)
  return app !== null && app.kind !== 'app'
}

function EditCard({ anchor, highlighted, viewId, callId, app }: { anchor?: string; highlighted?: boolean; viewId: string; callId: string; app: NonNullable<ReturnType<typeof editedAppOf>> }) {
  const hidden = useContext(ReplacedApps).has(viewId)
  if (hidden) return null
  return <AssistantRow anchor={anchor} highlighted={highlighted}><ChatApp viewId={viewId} callId={callId} app={app} /></AssistantRow>
}

/** The attribute the trace finds a row by (`data-item-id`, the view id); top-level rows only. */
export const ITEM_ANCHOR = 'data-item-id'

function AssistantRow({ anchor, highlighted, children }: { anchor?: string; highlighted?: boolean; children: ReactNode }) {
  return (
    <ChatMessage sender="assistant" name="" data-item-id={anchor} xstyle={highlighted ? styles.highlight : undefined}>
      <ChatMessageBubble variant="ghost" width="100%">
        {children}
      </ChatMessageBubble>
    </ChatMessage>
  )
}

/** The `show_app` calls still being written, for the end of the conversation. */
export function liveAppRows(calls: readonly LiveCall[]): ReactNode[] {
  return calls.filter((c) => c.name === SHOW_APP).map((c) => (
    <AssistantRow key={`live-${c.callId}`}>
      <AppBuilding title={parsePartialApp(c.args).title ?? 'your app'} />
    </AssistantRow>
  ))
}

function AssistantText({ text, streaming, hasActions }: { text: string; streaming: boolean; hasActions: boolean }) {
  const reducedMotion = usePrefersReducedMotion()
  return (
    <VStack aria-live={streaming ? 'polite' : undefined} aria-busy={streaming || undefined} data-testid="assistant-message">
      <Markdown text={text} isStreaming={streaming && !reducedMotion} />
      {hasActions && !streaming && <ReplyActions text={text} />}
    </VStack>
  )
}

export function Message({
  view,
  answer,
  onRetry,
  onContinue,
  onSend,
  rewind,
  depth = 1,
  highlighted = false,
  hasActions = false,
}: {
  view: MessageView
  answer(actionId: string, a: ActionAnswer): Promise<void>
  onRetry?: () => void
  onContinue?: () => void
  /** Sends a message (a user row's Retry and Edit); absent while a turn runs. */
  onSend?: (text: string) => void
  /** Going back to before this message, for a user row. */
  rewind?: Rewinding | undefined
  /** Subagent nesting: 1 in the conversation, one more inside each expanded subagent card. */
  depth?: number
  /** A reply shows Copy and Read aloud under it; not the words between the steps of a turn. */
  hasActions?: boolean
  /** Briefly marks the row (revealed from the trajectory). */
  highlighted?: boolean
}) {
  // Subagent items reuse the parent's item ids, so only top-level rows are anchors.
  const anchor = depth === 1 ? view.id : undefined
  switch (view.kind) {
    case 'user': {
      // The API's connect watcher posts "App connected: <app> (<account>). …" as the next input: a note, not the user's words.
      const connected = /^App connected: ([a-z0-9_-]+)(?: \((.+?)\))?\./u.exec(view.text)
      if (connected) {
        const [, app = '', account] = connected
        return (
          <AssistantRow anchor={anchor}>
            <HStack gap={2} vAlign="center" data-testid="app-connected-note">
              <AppLogo slug={app} name={appLabel(app)} size={16} />
              <Text type="supporting" color="secondary">
                {appLabel(app)} connected{account ? ` (${account})` : ''}, continuing
              </Text>
              <Icon icon={CheckCircleIcon} size="sm" color="success" />
            </HStack>
          </AssistantRow>
        )
      }
      return <UserMessage view={view} anchor={anchor} highlight={highlighted ? styles.highlight : undefined} onSend={onSend} rewind={rewind} />
    }
    case 'assistant':
      // A step that was only reasoning (or only tool calls) leaves an empty message: show nothing.
      if (!view.text) return null
      return (
        <AssistantRow anchor={anchor} highlighted={highlighted}>
          <AssistantText text={view.text} streaming={view.streaming} hasActions={hasActions} />
        </AssistantRow>
      )
    case 'reasoning':
      return (
        <AssistantRow anchor={anchor} highlighted={highlighted}>
          <ReasoningBlock text={view.text} streaming={view.streaming} />
        </AssistantRow>
      )
    case 'tool': {
      if (isMiniApp(view)) {
        const app = miniAppOf(view)
        // Complete arguments: the app. Failed or unusable HTML falls through to the tool card.
        if (app !== null) return <AssistantRow anchor={anchor} highlighted={highlighted}><ChatApp viewId={view.id} callId={view.callId} app={app} /></AssistantRow>
        // Arguments still streaming (cut-off JSON).
        if (view.status === 'running' && typeof view.args === 'string') {
          return <AssistantRow anchor={anchor} highlighted={highlighted}><AppBuilding title={buildingTitle(view)} /></AssistantRow>
        }
      }
      const shownId = brainAppId(view)
      if (shownId !== undefined) return <AssistantRow anchor={anchor} highlighted={highlighted}><BrainApp viewId={view.id} appId={shownId} /></AssistantRow>
      const edited = isCardEdit(view) ? editedAppOf(view) : null
      if (edited !== null) {
        // A finished edit of a document, spreadsheet, deck or page: the same card as `show_app` (one for each app and turn).
        return <EditCard anchor={anchor} highlighted={highlighted} viewId={view.id} callId={view.callId} app={edited} />
      }
      if (isPublishSite(view)) {
        const site = publishResultOf(view)
        if (site !== null) return <AssistantRow anchor={anchor} highlighted={highlighted}><PublishCard site={site} /></AssistantRow>
      }
      return (
        <AssistantRow anchor={anchor} highlighted={highlighted}>
          <ToolRows><ToolCard view={view} /></ToolRows>
        </AssistantRow>
      )
    }
    case 'subagent':
      // The chat's brain answers as the chat itself; a run that failed or was stopped keeps its card.
      if (view.brain === true && view.status !== 'failed' && view.status !== 'cancelled') {
        return (
          <AssistantRow anchor={anchor} highlighted={highlighted}>
            <BrainReply rows={renderRows} pages={view.pages} sessionId={view.sessionId} runId={view.subagentId} startedAt={view.startedAt} running={view.status === 'in_progress' || view.status === 'queued'} row={(step) => <Message view={step} answer={answer} depth={depth + 1} />} />
          </AssistantRow>
        )
      }
      return (
        <AssistantRow anchor={anchor} highlighted={highlighted}>
          <SubagentCard view={view} depth={depth} answer={answer} />
        </AssistantRow>
      )
    case 'command':
      return (
        <AssistantRow anchor={anchor} highlighted={highlighted}>
          <CommandResult view={view} />
        </AssistantRow>
      )
    case 'notice':
      return (
        <AssistantRow anchor={anchor} highlighted={highlighted}>
          <Notice view={view} onRetry={onRetry} onContinue={onContinue} />
        </AssistantRow>
      )
    case 'action': {
      const action = view.action
      if (action.type !== 'approval') {
        const what = action.type === 'function_call' ? `Waiting for ${action.name} to run` : 'Waiting for the sandbox to connect'
        return (
          <AssistantRow anchor={anchor} highlighted={highlighted}>
            <Text type="supporting">{what}</Text>
          </AssistantRow>
        )
      }
      return (
        <AssistantRow anchor={anchor} highlighted={highlighted}>
          {action.kind === 'user_question' ? (
            <QuestionCard action={action} answer={answer} />
          ) : (
            <ApprovalCard action={action} answer={answer} />
          )}
        </AssistantRow>
      )
    }
  }
}
