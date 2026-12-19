'use client'

/**
 * A spreadsheet draft can also open an Excel or CSV file: it shows in the grid and stays local like any other edit.
 *
 * The editor of a Docs or Sheets draft on the new-chat page: a blank document or spreadsheet, full width, with nothing
 * stored. Edits stay local until the user sends (the page promotes the draft on Send); `readRef` lets the page read the
 * content as it is now when a message is sent first.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { ArrowUpTrayIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import { FALLBACK_TITLE, type DraftKind } from '@/artifacts/draft'
import { blankDoc } from '@/chat/doc'
import { blankDeck } from '@/chat/slide-deck'
import { DeckEditor } from '@/ui/preview/DeckEditor'
import { blankSheetJson, stringifyWorkbook } from '@/chat/sheet'
import { shownOf } from '@/chat/sheet-import'
import { csrfToken, CSRF_HEADER } from '@/api/client'
import { DocEditor } from '@/ui/preview/DocEditor'
import { SheetEditor, type SheetControl } from '@/ui/preview/SheetEditor'

const styles = stylex.create({
  page: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, minInlineSize: 0, inlineSize: '100%' },
  header: { paddingBlock: 6, paddingInline: 12, flexShrink: 0 },
  frame: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, inlineSize: '100%', overflow: 'hidden' },
})

/** A draft has nothing saved yet, so it shows no save mark. */
const NO_MARK = (): void => undefined

/** The file a draft was opened from, and whether the person has changed it since. */
export interface DraftFile { file: File; edited: boolean }

type EditResult = { ok: true } | { ok: false; message: string }

const localSave = async (): Promise<EditResult> => ({ ok: true })

export function DraftCanvas({ kind, readRef, fileRef, importRef, showImport = true, end }: {
  kind: DraftKind
  readRef: MutableRefObject<(() => string) | null>
  /** Holds the opened file, for the page to put in the chat's workspace. */
  fileRef?: MutableRefObject<DraftFile | null>
  /** Set to what opens the file picker, for an Import button that lives elsewhere. */
  importRef?: MutableRefObject<(() => void) | null>
  showImport?: boolean
  /** After the title row's own controls. */
  end?: ReactNode
}) {
  // The blank content is fixed for this draft, so a re-render never resets the editor.
  const [blank] = useState(() => (kind === 'doc' ? blankDoc() : kind === 'deck' ? blankDeck() : blankSheetJson()))
  const control = useRef<SheetControl | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [notices, setNotices] = useState<string[]>([])
  const [shownRows, setShownRows] = useState<string | null>(null)
  // The grid as it first reported itself after an import: a later difference is the person's edit.
  const baseline = useRef<string | null>(null)
  const noteEdit = async (json: string): Promise<EditResult> => {
    const held = fileRef?.current
    if (held) {
      if (baseline.current === null) baseline.current = json
      else if (json !== baseline.current) held.edited = true
    }
    return { ok: true }
  }
  const importPicked = async (file: File | undefined) => {
    if (file === undefined) return
    setError(null)
    setNotices([])
    try {
      const res = await fetch(`/api/agentry/agents/sheet/parse?${new URLSearchParams({ name: file.name }).toString()}`, {
        method: 'POST',
        headers: { [CSRF_HEADER]: csrfToken(), 'content-type': 'application/octet-stream' },
        body: await file.arrayBuffer(),
        credentials: 'same-origin',
      })
      const data = await res.json().catch(() => ({})) as { workbook?: import('@/chat/sheet').Workbook; notices?: string[]; full?: { name: string; rows: number; csv: string }; error?: string }
      if (!res.ok || !data.workbook) throw new Error(data.error || 'Could not open this file.')
      if (control.current === null) return setError('The spreadsheet is still loading. Try again.')
      if (fileRef) fileRef.current = { file, edited: false }
      baseline.current = null
      setShownRows(data.full === undefined ? null : shownOf(data.workbook, data.full.rows))
      control.current.replaceWorkbook(data.workbook)
      setNotices(data.notices ?? [])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open this file.')
    }
  }
  useEffect(() => {
    if (!importRef) return
    importRef.current = () => picker.current?.click()
    return () => { importRef.current = null }
  }, [importRef])
  useEffect(() => {
    if (kind === 'sheet') {
      readRef.current = () => (control.current === null ? blank : stringifyWorkbook(control.current.workbook()))
      return () => { readRef.current = null }
    }
  }, [kind, blank, readRef])
  return (
    <div {...stylex.props(styles.page)} data-testid="draft-canvas" data-kind={kind}>
      <HStack gap={2} vAlign="center" xstyle={styles.header}>
        <StackItem size="fill">
          <HStack gap={2} vAlign="center">
            <Text weight="medium" maxLines={1}>{FALLBACK_TITLE[kind]}</Text>
            {shownRows !== null && <Text type="supporting" color="secondary" maxLines={1}>{shownRows}</Text>}
          </HStack>
        </StackItem>
        {kind === 'sheet' && (
          <>
            <input ref={picker} type="file" hidden accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-testid="draft-import-input" onChange={(e) => { void importPicked(e.target.files?.[0]); e.target.value = '' }} />
            {showImport && <Button label="Import" size="sm" variant="secondary" icon={<Icon icon={ArrowUpTrayIcon} size="sm" />} onClick={() => picker.current?.click()} />}
          </>
        )}
        {end}
      </HStack>
      {error !== null && <Banner status="error" title={error} />}
      {notices.length > 0 && <Banner status="warning" title={notices.join(' ')} />}
      <div {...stylex.props(styles.frame)}>
        {kind === 'doc'
          ? <DocEditor html={blank} live={false} editable onSave={localSave} readRef={readRef} onStatus={NO_MARK} />
          : kind === 'deck' ? <DeckEditor html={blank} onSave={localSave} readRef={readRef} />
          : <SheetEditor html={blank} editable={shownRows === null} onSave={noteEdit} controlRef={control} />}
      </div>
    </div>
  )
}
