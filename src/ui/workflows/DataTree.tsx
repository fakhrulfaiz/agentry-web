'use client'

/** A result as fields: the name, what kind it is and what it holds. Nested ones start closed. */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { CalendarIcon, CheckCircleIcon, ChevronDownIcon, ChevronRightIcon, CubeIcon, DocumentTextIcon, HashtagIcon, ListBulletIcon, MinusIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useState, type ComponentType, type DragEvent, type SVGProps } from 'react'
import { inWords, rows, type DataRow } from '@/workflows/data'
import { typeOf, type FieldType } from '@/workflows/template'

const TYPE: Record<FieldType, { icon: ComponentType<SVGProps<SVGSVGElement>>; words: string }> = {
  text: { icon: DocumentTextIcon, words: 'Text' },
  number: { icon: HashtagIcon, words: 'Number' },
  boolean: { icon: CheckCircleIcon, words: 'Yes or no' },
  list: { icon: ListBulletIcon, words: 'List' },
  object: { icon: CubeIcon, words: 'Group' },
  date: { icon: CalendarIcon, words: 'Date' },
  empty: { icon: MinusIcon, words: 'Empty' },
}

const styles = stylex.create({
  indent: (depth: number) => ({ paddingInlineStart: depth * 14 }),
  draggable: { cursor: 'grab' },
  chevron: { width: 24, flexShrink: 0 },
})

/** What a group or list says instead of its JSON. */
function example(value: string, type: FieldType): string {
  if (type === 'list') { const n = (JSON.parse(value) as unknown[]).length; return `${n} ${n === 1 ? 'item' : 'items'}` }
  if (type === 'object' && inWords(value) !== value) return inWords(value)
  if (type === 'object') return Object.keys(JSON.parse(value) as object).slice(0, 4).join(', ')
  return value
}

export function DataTree({ name, value, search = '', onPick, wantsList = false, whole = 'Whole result' }: {
  /** What the row for all of it is called. */
  whole?: string
  /** The name a reference starts with. */
  name: string
  value: string
  search?: string
  /** Without it the fields are only shown. */
  onPick?(reference: string): void
  wantsList?: boolean
}) {
  const all = rows(name, value)
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set())
  const q = search.trim().toLowerCase()
  const matches = (row: DataRow) => row.label.toLowerCase().includes(q) || (!['list', 'object'].includes(typeOf(row.value)) && row.value.toLowerCase().includes(q))

  let hiddenBelow = Infinity
  const shown = all.flatMap((row, index) => {
    const parent = (all[index + 1]?.depth ?? 0) > row.depth
    // The whole result and a list’s first item start open, the rest closed. A search opens all.
    const first = row.depth === 0 || (row.depth === 1 && row.label === '0')
    const open = q !== '' || first !== toggled.has(row.reference)
    if (q !== '') return matches(row) ? [{ row, parent: false, open }] : []
    if (row.depth > hiddenBelow) return []
    hiddenBelow = parent && !open ? row.depth : Infinity
    return [{ row, parent, open }]
  })

  return (
    <VStack gap={0.5}>
      {shown.map(({ row, parent, open }) => {
        const type = typeOf(row.value)
        const usable = !wantsList || type === 'list'
        const label = row.depth === 0 ? whole : /^\d+$/.test(row.label) ? `Item ${Number(row.label) + 1}` : row.label
        const drag = onPick && usable
        return (
          <HStack key={row.reference} gap={1} vAlign="center" xstyle={[styles.indent(row.depth), drag && styles.draggable]} {...(drag ? { draggable: true, onDragStart: (event: DragEvent) => event.dataTransfer.setData('text/plain', row.reference) } : {})}>
            <div {...stylex.props(styles.chevron)}>
              {parent && <IconButton label={`${open ? 'Close' : 'Open'} ${label}`} size="sm" variant="ghost" icon={<Icon icon={open ? ChevronDownIcon : ChevronRightIcon} size="xsm" />} onClick={() => setToggled((before) => { const next = new Set(before); if (!next.delete(row.reference)) next.add(row.reference); return next })} />}
            </div>
            <Icon icon={TYPE[type].icon} size="xsm" color="secondary" aria-label={TYPE[type].words} />
            {onPick
              ? <Button label={label} size="sm" variant="ghost" isDisabled={!usable} tooltip={usable ? `Use ${label}` : 'This box needs a list'} onMouseDown={(event) => event.preventDefault()} onClick={() => onPick(row.reference)} />
              : <Text weight="medium">{label}</Text>}
            <StackItem size="fill"><Text type="supporting" color="secondary" maxLines={1}>{example(row.value, type)}</Text></StackItem>
          </HStack>
        )
      })}
      {q !== '' && shown.length === 0 && <Text type="supporting" color="secondary">No field matches.</Text>}
    </VStack>
  )
}
