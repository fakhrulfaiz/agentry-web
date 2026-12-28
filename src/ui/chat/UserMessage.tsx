'use client'

/**
 * The user's message as a right-aligned bubble. Hovering it (or moving focus
 * into it) shows the actions under the bubble, as in claude.ai: Retry (send
 * the same text again), Edit (change the text, then send it) and Copy.
 *
 * With `rewind`, Retry and Edit go back: what came after the message is taken
 * back and, if wanted, the files changed since. The rows below turn grey while
 * the text is edited (`data-rewind-from`, styled in `app/globals.css`). Without
 * it, or where the agent cannot go back, the text is sent as a new message.
 */
import { Button } from '@astryxdesign/core/Button'
import { ChatMessage, ChatMessageBubble } from '@astryxdesign/core/Chat'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Switch } from '@astryxdesign/core/Switch'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { VStack } from '@astryxdesign/core/VStack'
import { ArrowPathIcon, CheckIcon, ChevronDownIcon, ChevronRightIcon, ClipboardDocumentIcon, PencilIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'
import { ApiError, isSignedOut } from '@/api/client'
import type { RewindChoice, RewindPreview } from '@/api/types'
import type { MessageView } from '@/chat/reducer'
import { goToLogin } from '@/chat/use-conversation'
import { FilesChangedDialog } from './FilesChangedDialog'
import { MessageFiles } from './MessageFiles'

type UserView = Extract<MessageView, { kind: 'user' }>

/** Going back to before this message. */
export interface Rewinding {
  preview: () => Promise<RewindPreview>
  /** Takes back what came after and sends `text`; rejects with the API's refusal. */
  send: (text: string, choice: RewindChoice) => Promise<void>
}

const COPIED_MS = 1500
const SUMMARISED = 'This part was summarised, so the chat cannot go back there.'

const styles = stylex.create({
  userText: { whiteSpace: 'pre-wrap' },
  // Hidden actions keep their space, so the list does not jump on hover. A touch screen has no hover: they always show.
  actions: { opacity: { default: 0, '@media (hover: none)': 1 }, transition: 'opacity 120ms ease' },
  shown: { opacity: 1 },
  editor: { width: '100%' },
  names: { overflowWrap: 'anywhere' },
})

export function UserMessage({
  view,
  anchor,
  highlight,
  onSend,
  rewind,
  body,
  group,
}: {
  view: UserView
  anchor?: string | undefined
  highlight?: stylex.StyleXStyles
  /** Sends a message; absent while a turn runs (Retry and Edit are then hidden). */
  onSend?: ((text: string) => void) | undefined
  /** Absent where the chat cannot go back to this message. */
  rewind?: Rewinding | undefined
  /** Shown in the bubble instead of the plain text and files. */
  body?: ReactNode
  group?: 'first' | 'middle' | 'last'
}) {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(view.text)
  const [copied, setCopied] = useState(false)
  /** `'none'`: nothing to go back with, so the text is sent as a new message. */
  const [preview, setPreview] = useState<RewindPreview | 'none' | null>(null)
  const [restore, setRestore] = useState(true)
  const [listed, setListed] = useState(false)
  const [conflicts, setConflicts] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(view.text)
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), COPIED_MS)
    } catch {
      // Clipboard refused (insecure context, permission): nothing to show.
    }
  }

  const look = async (): Promise<RewindPreview | 'none'> => {
    if (rewind === undefined) return 'none'
    try {
      const found = await rewind.preview()
      return found.reason === 'not_supported' ? 'none' : found
    } catch (err) {
      if (isSignedOut(err)) goToLogin()
      // An API from before rewinding.
      return 'none'
    }
  }
  const open = (found: RewindPreview | 'none' | null) => {
    setDraft(view.text)
    setPreview(found)
    setRestore(true)
    setListed(false)
    setError(null)
    setEditing(true)
  }
  const startEdit = () => {
    open(rewind === undefined ? 'none' : null)
    if (rewind !== undefined) void look().then(setPreview)
  }
  const close = () => {
    setEditing(false)
    setConflicts(null)
  }
  const files = preview !== null && preview !== 'none' && preview.can_restore && preview.total > 0 ? preview : null
  const blocked = preview !== null && preview !== 'none' && preview.reason !== null

  const goBack = async (text: string, choice: RewindChoice) => {
    setBusy(true)
    setError(null)
    try {
      await rewind!.send(text, choice)
      close()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      const changed = err instanceof ApiError && err.code === 'files_changed'
      setConflicts(changed ? err.files : null)
      if (!changed) setError(err instanceof ApiError ? err.message : 'Could not send that.')
    } finally {
      setBusy(false)
    }
  }
  const send = (force = false) => {
    const text = draft.trim()
    if (!text || !onSend || preview === null || blocked) return
    if (preview === 'none') {
      close()
      onSend(text)
      return
    }
    void goBack(text, { restore_files: files !== null && restore, ...(force ? { force } : {}) })
  }
  const retry = async () => {
    if (rewind === undefined) return onSend?.(view.text)
    const found = await look()
    if (found === 'none') return onSend?.(view.text)
    // With files to decide about, or a refusal to show, the editor comes first.
    if (found.reason !== null || (found.can_restore && found.total > 0)) return open(found)
    open(found)
    await goBack(view.text, { restore_files: false })
  }
  const onEditorKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close()
    else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && (e.target as HTMLElement).tagName === 'TEXTAREA') {
      e.preventDefault()
      send()
    }
  }
  const onBlur = (e: FocusEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false)
  }

  if (editing) {
    return (
      <ChatMessage sender="user" name="" data-user-message data-item-id={anchor} xstyle={highlight} {...(rewind !== undefined && preview !== 'none' && !blocked ? { 'data-rewind-from': true } : {})}>
        <VStack gap={2} xstyle={styles.editor} onKeyDown={onEditorKey}>
          {view.files && <MessageFiles files={view.files} />}
          <TextArea label="Edit message" isLabelHidden value={draft} onChange={setDraft} rows={Math.min(8, Math.max(2, draft.split('\n').length))} hasAutoFocus />
          {files !== null && (
            <VStack gap={1}>
              <HStack gap={1} vAlign="center">
                <Switch label={`Put ${String(files.total)} ${files.total === 1 ? 'file' : 'files'} back`} value={restore} onChange={setRestore} size="sm" />
                <IconButton label={listed ? 'Hide the files' : 'Show the files'} tooltip={listed ? 'Hide' : 'Show'} variant="ghost" size="sm" icon={<Icon icon={listed ? ChevronDownIcon : ChevronRightIcon} size="sm" />} onClick={() => setListed(!listed)} />
              </HStack>
              {listed && (
                <VStack gap={0} xstyle={styles.names}>
                  {files.files.map((file) => <Text key={file.path} type="supporting" color="secondary">{file.display}</Text>)}
                </VStack>
              )}
            </VStack>
          )}
          {blocked && <Text type="supporting" color="secondary">{preview.reason === 'summarised' ? SUMMARISED : 'Wait until the chat has finished.'}</Text>}
          {error !== null && <Text type="supporting" color="secondary" role="alert">{error}</Text>}
          <HStack gap={2} hAlign="end">
            <Button label="Cancel" variant="ghost" size="sm" onClick={close} />
            <Button label="Send" variant="primary" size="sm" isLoading={busy} isDisabled={!draft.trim() || !onSend || preview === null || blocked} onClick={() => send()} />
          </HStack>
        </VStack>
        <FilesChangedDialog files={conflicts} isBusy={busy} onCancel={() => setConflicts(null)} onConfirm={() => send(true)} />
      </ChatMessage>
    )
  }

  const visible = hovered || focused || copied
  const canSend = onSend !== undefined && view.text.length > 0
  return (
    <ChatMessage
      sender="user"
      name=""
      data-user-message
      data-item-id={anchor}
      xstyle={highlight}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={onBlur}
      metadata={
        <HStack gap={0.5} hAlign="end" xstyle={[styles.actions, visible && styles.shown]} data-testid="user-message-actions">
          {canSend && (
            <IconButton label="Retry" tooltip="Retry" variant="ghost" size="sm" icon={<Icon icon={ArrowPathIcon} size="sm" />} onClick={() => void retry()} />
          )}
          {canSend && <IconButton label="Edit" tooltip="Edit" variant="ghost" size="sm" icon={<Icon icon={PencilIcon} size="sm" />} onClick={startEdit} />}
          {view.text.length > 0 && (
            <IconButton
              label={copied ? 'Copied' : 'Copy'}
              tooltip={copied ? 'Copied' : 'Copy'}
              variant="ghost"
              size="sm"
              icon={<Icon icon={copied ? CheckIcon : ClipboardDocumentIcon} size="sm" />}
              onClick={() => void copy()}
            />
          )}
        </HStack>
      }
    >
      <ChatMessageBubble {...(group === undefined ? {} : { group })}>
        {body ?? (
          <VStack gap={2}>
            {view.files && <MessageFiles files={view.files} />}
            {view.text && <Text xstyle={styles.userText}>{view.text}</Text>}
          </VStack>
        )}
      </ChatMessageBubble>
    </ChatMessage>
  )
}
