import type { ReactNode } from 'react'
import { brainName, brainSections, isOutside, outsideSections, parseBrainValue, type Brain } from '@/coding/brain'
import { codingLogo, type Harness } from '@/coding/tools'
import { Avatar } from '@astryxdesign/core/Avatar'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { AgentryMark } from '@/ui/brand/Wordmark'
import { AppLogo } from '@/ui/shared/AppLogo'

/** A brain's logo for a picker row: the agent's own (one of your agents has none and shows its letters), or Agentry's mark for its own loop (`null`). */
export function brainIcon(brain: Brain | null, name = ''): ReactNode {
  if (brain === null) return <Icon icon={AgentryMark} color="accent" size="sm" />
  if (isOutside(brain)) return <HStack aria-hidden><Avatar name={name || brainName(brain, [])} size={16} tooltip={false} /></HStack>
  return <AppLogo slug={codingLogo(brain.tool)} name={name || brain.tool} size={16} />
}

/** Agentry's own models with its mark, so the closed picker shows who runs the loop. */
export const withAgentryIcon = <T extends object>(options: readonly T[]): Array<T & { icon: ReactNode }> => options.map((option) => ({ ...option, icon: brainIcon(null) }))

/** `brainSections` with each agent's logo on its rows. Generic: used by the default brain, agents and bots; `only: 'outside'` leaves out the coding tools (a new chat). */
export function brainOptions(harnesses: readonly Harness[], current: Brain | null, only?: 'outside') {
  return (only === 'outside' ? outsideSections : brainSections)(harnesses, current).map((section) => ({
    ...section,
    options: section.options.map((option) => {
      const brain = parseBrainValue(option.value)
      return brain === undefined ? option : { ...option, icon: brainIcon(brain, isOutside(brain) ? brainName(brain, harnesses) : section.title) }
    }),
  }))
}
