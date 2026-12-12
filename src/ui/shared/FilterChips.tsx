'use client'

/**
 * A row of filter chips with counts (a count of zero stays visible but quiet), and `useStoredChoice`, which
 * remembers the chosen one in this browser like `useViewMode`.
 */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useState } from 'react'

const styles = stylex.create({ quiet: { opacity: 0.6 } })

export interface FilterChip<Id extends string> { id: Id; label: string; count: number }

export function useStoredChoice<Id extends string>(name: string, fallback: Id, valid: readonly Id[]): [Id, (next: Id) => void] {
  const key = `agentry.choice.${name}`
  const [value, setValue] = useState<Id>(fallback)
  // Read after mounting so the server's markup and the first client render match.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(key)
      if (stored !== null && (valid as readonly string[]).includes(stored)) setValue(stored as Id)
    } catch {
      // Storage can be blocked; the choice is only a convenience.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const choose = (next: Id) => {
    setValue(next)
    try {
      window.localStorage.setItem(key, next)
    } catch {
      // Not remembered, still applied.
    }
  }
  return [value, choose]
}

export function FilterChips<Id extends string>({ label, chips, value, onChange }: {
  label: string
  chips: ReadonlyArray<FilterChip<Id>>
  value: Id
  onChange(next: Id): void
}) {
  return (
    <HStack gap={1} wrap="wrap" role="group" aria-label={label}>
      {chips.map((chip) => (
        <Button
          key={chip.id}
          size="sm"
          variant={chip.id === value ? 'secondary' : 'ghost'}
          label={chip.count > 0 ? `${chip.label} ${chip.count}` : chip.label}
          aria-pressed={chip.id === value}
          xstyle={chip.count === 0 && chip.id !== value ? styles.quiet : undefined}
          onClick={() => onChange(chip.id)}
        />
      ))}
    </HStack>
  )
}
