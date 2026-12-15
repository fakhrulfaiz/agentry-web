'use client'

/**
 * The editor of a Docs or Sheets draft on the new-chat page: a blank document or spreadsheet, full width, with nothing
 * stored. `onEdit` is told of the first real edit (the editors' own autosave rule: a change from what was loaded);
 * `readRef` lets the page read the content as it is now when a message is sent first.
 */
import { Text } from '@astryxdesign/core/Text'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { FALLBACK_TITLE, type DraftKind } from '@/artifacts/draft'
import { blankDoc } from '@/chat/doc'
import { blankSheetJson, stringifyWorkbook } from '@/chat/sheet'
import { DocEditor } from '@/ui/preview/DocEditor'
import { SheetEditor, type SheetControl } from '@/ui/preview/SheetEditor'

const styles = stylex.create({
  page: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, inlineSize: '100%', maxInlineSize: 960, marginInline: 'auto', paddingInline: 16 },
  header: { paddingBlock: 8, flexShrink: 0 },
  frame: {
    display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, inlineSize: '100%', overflow: 'hidden',
    borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-card'],
  },
})

/** A draft has nothing saved yet, so it shows no save mark. */
const NO_MARK = (): void => undefined

type EditResult = { ok: true } | { ok: false; message: string }

export function DraftCanvas({ kind, onEdit, readRef }: {
  kind: DraftKind
  onEdit: (content: string) => Promise<EditResult>
  readRef: MutableRefObject<(() => string) | null>
}) {
  // The blank content is fixed for this draft, so a re-render never resets the editor.
  const [blank] = useState(() => (kind === 'doc' ? blankDoc() : blankSheetJson()))
  const control = useRef<SheetControl | null>(null)
  useEffect(() => {
    if (kind === 'sheet') {
      readRef.current = () => (control.current === null ? blank : stringifyWorkbook(control.current.workbook()))
      return () => { readRef.current = null }
    }
  }, [kind, blank, readRef])
  return (
    <div {...stylex.props(styles.page)} data-testid="draft-canvas" data-kind={kind}>
      <Text weight="medium" maxLines={1} xstyle={styles.header}>{FALLBACK_TITLE[kind]}</Text>
      <div {...stylex.props(styles.frame)}>
        {kind === 'doc'
          ? <DocEditor html={blank} live={false} editable onSave={onEdit} readRef={readRef} onStatus={NO_MARK} />
          : <SheetEditor html={blank} editable onSave={onEdit} controlRef={control} />}
      </div>
    </div>
  )
}
