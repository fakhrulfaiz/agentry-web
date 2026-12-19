'use client'

/** A text field whose `{{…}}` references show as chips, removed with one keypress. The value stays plain text. */
import { Field } from '@astryxdesign/core/Field'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { borderVars, colorVars, radiusVars, spacingVars, textSizeVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { createContext, useContext, useId, useLayoutEffect, useRef, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react'
import { chipOf, segments } from '@/workflows/template'

/** What a focused field lets a picker do. */
export interface TemplateHandle {
  insert(text: string): void
  /** The box itself, gone from the page once its field is. */
  element: HTMLElement
  /** Only lists make sense here (a “for each” box). */
  wantsList: boolean
}

export const TemplateContext = createContext<{
  /** The step names a chip may belong to. */
  names: readonly string[]
  /** The value with its references filled from the data at hand, or `null` when there is none. */
  preview(value: string): string | null
  focused(handle: TemplateHandle): void
}>({ names: [], preview: () => null, focused: () => {} })

const styles = stylex.create({
  wrap: { position: 'relative', width: '100%' },
  box: {
    width: '100%',
    boxSizing: 'border-box',
    paddingBlock: spacingVars['--spacing-2'],
    paddingInline: spacingVars['--spacing-3'],
    borderWidth: borderVars['--border-width'],
    borderStyle: 'solid',
    borderColor: colorVars['--color-border-emphasized'],
    borderRadius: radiusVars['--radius-element'],
    backgroundColor: colorVars['--color-background-card'],
    fontSize: textSizeVars['--font-size-base'],
    lineHeight: 1.7,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    caretColor: colorVars['--color-accent'],
    outlineWidth: { default: 0, ':focus': 2 },
    outlineStyle: 'solid',
    outlineColor: colorVars['--color-accent'],
    outlineOffset: -1,
  },
  rows: (rows: number) => ({ minHeight: `calc(${rows * 1.7}em + 1rem)` }),
  // One line stands as tall as the other inputs.
  line: { paddingBlock: spacingVars['--spacing-1'], lineHeight: 1.6, minHeight: 32 },
  placeholder: { position: 'absolute', insetBlockStart: spacingVars['--spacing-1'], insetInlineStart: spacingVars['--spacing-3'], pointerEvents: 'none' },
  chip: {
    display: 'inline-block',
    marginInline: 1,
    paddingInline: spacingVars['--spacing-2'],
    borderRadius: radiusVars['--radius-element'],
    backgroundColor: colorVars['--color-accent-muted'],
    color: colorVars['--color-text-accent'],
    fontSize: textSizeVars['--font-size-sm'],
    fontWeight: 500,
    lineHeight: 1.5,
    whiteSpace: 'nowrap',
    userSelect: 'all',
    cursor: 'default',
  },
  lost: { backgroundColor: colorVars['--color-error-muted'], color: colorVars['--color-text-primary'] },
})

function chipElement(reference: string, names: readonly string[]): HTMLSpanElement {
  const { step, path, known } = chipOf(reference, names)
  const chip = document.createElement('span')
  chip.contentEditable = 'false'
  chip.dataset.ref = reference
  chip.className = stylex.props(styles.chip, !known && styles.lost).className ?? ''
  chip.title = known ? reference : `No step called “${step}” comes before this one`
  chip.textContent = path === '' ? step : `${step} › ${path.replaceAll('.', ' › ')}`
  return chip
}

const nodesFor = (value: string, names: readonly string[]): Node[] =>
  segments(value).map((part) => ('text' in part ? document.createTextNode(part.text) : chipElement(part.reference, names)))

function paint(box: HTMLElement, value: string, names: readonly string[]) {
  const nodes = nodesFor(value, names)
  // A last line break shows no caret line on its own.
  if (value.endsWith('\n')) nodes.push(Object.assign(document.createElement('br'), { className: 'end' }))
  box.replaceChildren(...nodes)
}

/** The text the box stands for. */
export function readBox(box: Node): string {
  let out = ''
  for (const node of box.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) out += (node.textContent ?? '').replaceAll(' ', ' ')
    else if (node instanceof HTMLElement && node.dataset.ref !== undefined) out += node.dataset.ref
    else if (node instanceof HTMLBRElement) out += node.className === 'end' ? '' : '\n'
    else out += `${node instanceof HTMLDivElement && out !== '' && !out.endsWith('\n') ? '\n' : ''}${readBox(node)}`
  }
  return out
}

export function TemplateField({ label, description, value, onChange, rows = 1, placeholder, isLabelHidden = false, wantsList = false }: {
  label: string
  description?: string
  value: string
  onChange(value: string): void
  /** One row keeps it a single line. */
  rows?: number
  placeholder?: string
  isLabelHidden?: boolean
  wantsList?: boolean
}) {
  const { names, preview, focused } = useContext(TemplateContext)
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const caret = useRef<Range | null>(null)
  const painted = useRef<string>('')
  const change = useRef(onChange)
  change.current = onChange

  // Only what did not come from typing is drawn again, so the caret is left alone.
  useLayoutEffect(() => {
    const el = box.current!
    const key = names.join('\n')
    if (readBox(el) !== value || painted.current !== key) paint(el, value, names)
    painted.current = key
  }, [value, names])

  const emit = () => {
    const next = readBox(box.current!)
    if (next === '') box.current!.replaceChildren()
    change.current(next)
  }

  const remember = () => {
    const selection = window.getSelection()
    if (selection && selection.rangeCount > 0 && box.current!.contains(selection.anchorNode)) caret.current = selection.getRangeAt(0).cloneRange()
  }

  const insert = (text: string) => {
    const el = box.current!
    let range = caret.current
    if (!range || !el.contains(range.startContainer)) {
      range = document.createRange()
      range.selectNodeContents(el)
      range.collapse(false)
    }
    el.focus()
    range.deleteContents()
    const nodes = nodesFor(text, names)
    const fragment = document.createDocumentFragment()
    fragment.append(...nodes)
    range.insertNode(fragment)
    const last = nodes.at(-1)
    if (last) range.setStartAfter(last)
    range.collapse(true)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    caret.current = range.cloneRange()
    emit()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (rows === 1) return
    remember()
    insert('\n')
    if (readBox(box.current!).endsWith('\n') && !box.current!.querySelector('br.end')) box.current!.append(Object.assign(document.createElement('br'), { className: 'end' }))
  }
  const onPaste = (event: ClipboardEvent) => {
    event.preventDefault()
    remember()
    const text = event.clipboardData.getData('text/plain')
    insert(rows === 1 ? text.replace(/\s*\n\s*/g, ' ') : text)
  }
  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    const at = document.caretRangeFromPoint?.(event.clientX, event.clientY)
    if (at) caret.current = at
    insert(event.dataTransfer.getData('text/plain'))
  }

  const filled = value.includes('{{') ? preview(value) : null
  return (
    <Field label={label} inputID={id} labelID={`${id}-label`} isGroupLabel isLabelHidden={isLabelHidden} {...(description === undefined ? {} : { description })} width="100%">
      <VStack gap={1}>
        <div {...stylex.props(styles.wrap)}>
          {value === '' && placeholder !== undefined && <div {...stylex.props(styles.placeholder)} aria-hidden><Text color="secondary">{placeholder}</Text></div>}
          <div
            ref={box}
            id={id}
            role="textbox"
            aria-labelledby={`${id}-label`}
            aria-multiline={rows > 1}
            contentEditable
            suppressContentEditableWarning
            spellCheck={false}
            {...stylex.props(styles.box, rows === 1 ? styles.line : styles.rows(rows))}
            onInput={() => { emit(); remember() }}
            onKeyUp={remember}
            onMouseUp={remember}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onDrop={onDrop}
            onFocus={(event) => focused({ insert, wantsList, element: event.currentTarget })}
            // A reference typed by hand becomes a chip on leaving.
            onBlur={() => { remember(); paint(box.current!, readBox(box.current!), names); caret.current = null }}
          />
        </div>
        {filled !== null && filled !== '' && <Text type="supporting" color="secondary" maxLines={3} wordBreak="break-word">→ {filled}</Text>}
      </VStack>
    </Field>
  )
}
