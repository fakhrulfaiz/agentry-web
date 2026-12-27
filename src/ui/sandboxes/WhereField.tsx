'use client'

/** "Where": one location to run on (this machine or a connected sandbox service). One that is down is off and says why. */
import { Selector } from '@astryxdesign/core/Selector'
import type { Location } from '@/sandboxes/services'

export function WhereField({ locations, value, onChange, isDisabled }: { locations: readonly Location[]; value: string | undefined; onChange(id: string): void; isDisabled?: boolean }) {
  return (
    <Selector
      label="Where"
      options={locations.map((location) => ({
        value: location.id,
        label: location.name,
        ...(location.isDown ? { description: location.reason ?? 'Not reachable', disabled: true } : location.hasNoChat ? { description: 'Chats cannot run there' } : {}),
      }))}
      value={value}
      onChange={(id) => { if (id) onChange(id) }}
      {...(isDisabled === true ? { isDisabled: true } : {})}
      width="100%"
    />
  )
}
