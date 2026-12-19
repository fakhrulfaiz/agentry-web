'use client'

/**
 * The document canvas while the agent writes, when the document may not be changed, and for a document Univer cannot
 * hold exactly (`DocEditor` picks): a Tiptap editor with a slim toolbar and autosave. It shows what the agent writes as it arrives
 * (`live`, read-only), and a person edits and the text saves itself (`onSave`, about a second and a half after the last
 * key). Tiptap parses the HTML into its own schema, so anything outside headings, text, lists, quotes, code, links and
 * tables is dropped: that is what keeps model- and person-written HTML safe to show here.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Divider } from '@astryxdesign/core/Divider'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import {
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  BoldIcon,
  ChatBubbleBottomCenterTextIcon,
  CodeBracketSquareIcon,
  ItalicIcon,
  LinkIcon,
  ListBulletIcon,
  NumberedListIcon,
  TableCellsIcon,
  UnderlineIcon,
} from '@heroicons/react/24/outline'
import { EditorContent, useEditor } from '@tiptap/react'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import { FormDialog } from '@/ui/shared/FormDialog'
import { docExtensions, normalizeDoc } from './doc-schema'
import './doc-editor.css'

/** How long after the last key the text is saved. */
export const SAVE_DELAY_MS = 1500

/** `ok: false` carries why, and `latest` (the newest text) when the document changed elsewhere. */
export type DocSaveResult = { ok: true } | { ok: false; message: string; latest?: string }

const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, inlineSize: '100%' },
  bar: { paddingBlock: 4, paddingInline: 8, flexShrink: 0, borderBlockEndWidth: 1, borderBlockEndStyle: 'solid', borderBlockEndColor: 'var(--color-border)' },
  rule: { blockSize: 16, flexShrink: 0 },
  status: { marginInlineStart: 'auto', flexShrink: 0, paddingInlineStart: 8 },
  scroll: { flexGrow: 1, minBlockSize: 0, overflow: 'auto' },
})

const BLOCKS = [
  { value: 'p', label: 'Paragraph' },
  { value: '1', label: 'Heading 1' },
  { value: '2', label: 'Heading 2' },
  { value: '3', label: 'Heading 3' },
  { value: '4', label: 'Heading 4' },
]

type Status = 'saved' | 'saving' | 'unsaved' | 'failed'
const STATUS_WORDS: Record<Status, string> = { saved: 'Saved', saving: 'Saving…', unsaved: 'Unsaved', failed: 'Not saved' }

export function TiptapDocEditor({ html, live, editable, onSave, onStatus, readRef }: {
  /** The text to show: the newest version (while `live`, what has arrived so far). */
  html: string
  /** The agent is writing it: read-only. */
  live: boolean
  /** A person may change it (an older version or a missing connection may not be). */
  editable: boolean
  onSave: (html: string) => Promise<DocSaveResult>
  /** Where the save mark goes when the page shows it elsewhere (the canvas header); without it the mark sits in the toolbar. */
  onStatus?: (mark: string) => void
  /** Filled with a reader of the text as it is now, saved or not (a draft that turns into a chat reads it). */
  readRef?: MutableRefObject<(() => string) | null>
}) {
  const canEdit = editable && !live
  const canEditRef = useRef(canEdit)
  canEditRef.current = canEdit
  const [status, setStatus] = useState<Status>('saved')
  const [failure, setFailure] = useState<string | null>(null)
  const dirty = useRef(false)
  const saving = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const lastHtml = useRef(html)
  /** The editor's own text of what was loaded or last saved. */
  const baseline = useRef<string | null>(null)
  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave
  const flushRef = useRef<() => Promise<void>>(async () => undefined)

  const schedule = () => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void flushRef.current(), SAVE_DELAY_MS)
  }

  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    content: html,
    editable: canEdit,
    extensions: docExtensions(),
    editorProps: { attributes: { class: 'doc-editor', 'aria-label': 'Document', role: 'textbox', 'aria-multiline': 'true' } },
    onUpdate: ({ editor: e }) => {
      if (!canEditRef.current) return
      const now = e.getHTML()
      // Only a change from what was loaded or last saved is a person's edit.
      // Settling the loaded text can raise an update before anything else has run: that text is the baseline.
      baseline.current ??= normalizeDoc(lastHtml.current)
      if (now === baseline.current) return
      lastHtml.current = now
      dirty.current = true
      setStatus('unsaved')
      schedule()
    },
  })

  useEffect(() => {
    if (!readRef || !editor) return
    readRef.current = () => editor.getHTML()
    return () => { readRef.current = null }
  }, [editor, readRef])

  flushRef.current = async () => {
    if (saving.current || !dirty.current) return
    saving.current = true
    dirty.current = false
    setStatus('saving')
    const sent = lastHtml.current
    const result = await onSaveRef.current(sent)
    saving.current = false
    if (result.ok) baseline.current = sent
    if (!result.ok) {
      dirty.current = false
      setStatus('failed')
      setFailure(result.message)
      if (result.latest !== undefined && editor) {
        editor.commands.setContent(result.latest, { emitUpdate: false })
        lastHtml.current = baseline.current = editor.getHTML()
      }
      return
    }
    setFailure(null)
    if (dirty.current) schedule()
    else setStatus('saved')
  }

  useEffect(() => {
    editor?.setEditable(canEdit)
  }, [editor, canEdit])

  // Text from outside (a streamed chunk, a newer version, another version picked) replaces the page unless the person has unsaved changes.
  useEffect(() => {
    if (!editor || dirty.current || saving.current) return
    if (editor.getHTML() !== html) editor.commands.setContent(html, { emitUpdate: false })
    lastHtml.current = baseline.current = editor.getHTML()
  }, [editor, html])

  // Leaving with unsaved text saves it.
  useEffect(() => () => {
    window.clearTimeout(timer.current)
    if (dirty.current && !saving.current) void onSaveRef.current(lastHtml.current)
  }, [])

  const [linkOpen, setLinkOpen] = useState(false)
  const [href, setHref] = useState('')
  const openLink = () => {
    if (!editor) return
    setHref((editor.getAttributes('link').href as string | undefined) ?? '')
    setLinkOpen(true)
  }
  const applyLink = () => {
    if (!editor) return
    const value = href.trim()
    const chain = editor.chain().focus().extendMarkRange('link')
    if (value === '') chain.unsetLink().run()
    else chain.setLink({ href: /^[a-z][a-z0-9+.-]*:|^[/#]/iu.test(value) ? value : `https://${value}` }).run()
    setLinkOpen(false)
  }

  const mark = canEdit ? STATUS_WORDS[status] : live ? 'Writing…' : ''
  useEffect(() => { onStatus?.(mark) }, [onStatus, mark])
  useEffect(() => () => onStatus?.(''), [onStatus])
  const level = editor ? ([1, 2, 3, 4] as const).find((n) => editor.isActive('heading', { level: n })) : undefined
  const tool = (label: string, icon: ReactNode, active: boolean, run: () => void, disabled = false): ReactNode => (
    <IconButton label={label} tooltip={label} size="sm" variant={active ? 'secondary' : 'ghost'} aria-pressed={active} icon={icon} isDisabled={!canEdit || disabled} onClick={run} />
  )
  const chain = () => editor!.chain().focus()

  return (
    <div {...stylex.props(styles.root)} data-testid="doc-editor">
      <HStack gap={1} vAlign="center" wrap="wrap" xstyle={styles.bar} role="toolbar" aria-label="Formatting">
        {editor && (
          <>
            <Selector
              label="Text style"
              isLabelHidden
              size="sm"
              variant="ghost"
              options={BLOCKS}
              value={level === undefined ? 'p' : String(level)}
              isDisabled={!canEdit}
              onChange={(v) => (v === 'p' ? chain().setParagraph().run() : chain().setHeading({ level: Number(v) as 1 | 2 | 3 | 4 }).run())}
            />
            <Divider orientation="vertical" xstyle={styles.rule} />
            {tool('Bold', <Icon icon={BoldIcon} size="sm" />, editor.isActive('bold'), () => chain().toggleBold().run())}
            {tool('Italic', <Icon icon={ItalicIcon} size="sm" />, editor.isActive('italic'), () => chain().toggleItalic().run())}
            {tool('Underline', <Icon icon={UnderlineIcon} size="sm" />, editor.isActive('underline'), () => chain().toggleUnderline().run())}
            {tool('Link', <Icon icon={LinkIcon} size="sm" />, editor.isActive('link'), openLink)}
            <Divider orientation="vertical" xstyle={styles.rule} />
            {tool('Bullet list', <Icon icon={ListBulletIcon} size="sm" />, editor.isActive('bulletList'), () => chain().toggleBulletList().run())}
            {tool('Numbered list', <Icon icon={NumberedListIcon} size="sm" />, editor.isActive('orderedList'), () => chain().toggleOrderedList().run())}
            {tool('Quote', <Icon icon={ChatBubbleBottomCenterTextIcon} size="sm" />, editor.isActive('blockquote'), () => chain().toggleBlockquote().run())}
            {tool('Code block', <Icon icon={CodeBracketSquareIcon} size="sm" />, editor.isActive('codeBlock'), () => chain().toggleCodeBlock().run())}
            {tool('Insert table', <Icon icon={TableCellsIcon} size="sm" />, editor.isActive('table'), () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), editor.isActive('table'))}
            <Divider orientation="vertical" xstyle={styles.rule} />
            {tool('Undo', <Icon icon={ArrowUturnLeftIcon} size="sm" />, false, () => chain().undo().run(), !editor.can().undo())}
            {tool('Redo', <Icon icon={ArrowUturnRightIcon} size="sm" />, false, () => chain().redo().run(), !editor.can().redo())}
          </>
        )}
        {onStatus === undefined && (
          <Text type="supporting" color={status === 'failed' ? 'primary' : 'secondary'} maxLines={1} xstyle={styles.status} data-testid="doc-status">
            {mark}
          </Text>
        )}
      </HStack>
      {status === 'failed' && failure !== null && <Banner status="error" title={failure} />}
      <div {...stylex.props(styles.scroll)} data-doc-surface>
        <EditorContent editor={editor} />
      </div>
      <FormDialog
        isOpen={linkOpen}
        onClose={() => setLinkOpen(false)}
        title="Link"
        width={420}
        action={{ label: 'Apply' }}
        onSubmit={(e) => { e.preventDefault(); applyLink() }}
      >
        <TextInput label="Address" value={href} onChange={setHref} />
      </FormDialog>
    </div>
  )
}

