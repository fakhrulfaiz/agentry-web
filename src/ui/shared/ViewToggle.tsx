'use client'

/**
 * A Grid / List switch for a collection, and the hook that remembers the choice in this browser
 * (grid until chosen).
 */
import { Icon } from '@astryxdesign/core/Icon'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { ListBulletIcon, Squares2X2Icon } from '@heroicons/react/24/outline'
import { useEffect, useState } from 'react'

export type ViewMode = 'grid' | 'list'

export function useViewMode(name: string): [ViewMode, (next: ViewMode) => void] {
  const key = `agentry.view.${name}`
  const [mode, setMode] = useState<ViewMode>('grid')
  // Read after mounting, so the server's markup and the first client render match.
  useEffect(() => {
    try {
      if (window.localStorage.getItem(key) === 'list') setMode('list')
    } catch {
      // Storage can be blocked; the choice is only a convenience.
    }
  }, [key])
  const choose = (next: ViewMode) => {
    setMode(next)
    try {
      window.localStorage.setItem(key, next)
    } catch {
      // Not remembered, still applied.
    }
  }
  return [mode, choose]
}

export function ViewToggle({ value, onChange }: { value: ViewMode; onChange(next: ViewMode): void }) {
  return (
    <SegmentedControl label="View" size="sm" value={value} onChange={(next) => onChange(next === 'list' ? 'list' : 'grid')}>
      <SegmentedControlItem value="grid" label="Grid view" isLabelHidden icon={<Icon icon={Squares2X2Icon} size="sm" />} />
      <SegmentedControlItem value="list" label="List view" isLabelHidden icon={<Icon icon={ListBulletIcon} size="sm" />} />
    </SegmentedControl>
  )
}
