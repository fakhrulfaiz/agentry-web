'use client'

/** A small "From" picker over the page scope's sources (in Bot mode, the bots); renders nothing without a scope or with one source. */
import { Selector } from '@astryxdesign/core/Selector'
import { usePageScope } from './page-scope'

/** `value` is a source id, or `''` for all of them. */
export function SourcePicker({ value, onChange, allLabel = 'All' }: { value: string; onChange(next: string): void; allLabel?: string }) {
  const scope = usePageScope()
  if (scope === null || scope.sources.length < 2) return null
  return (
    <Selector
      label="From"
      isLabelHidden
      size="sm"
      width="14rem"
      value={value}
      onChange={(next) => onChange(next ?? '')}
      options={[{ value: '', label: `From: ${allLabel}` }, ...scope.sources.map((source) => ({ value: source.id, label: source.label }))]}
    />
  )
}
