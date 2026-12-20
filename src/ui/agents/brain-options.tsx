import type { ReactNode } from 'react'
import { brainSections, parseBrainValue, type Brain } from '@/coding/brain'
import { codingLogo, type Harness } from '@/coding/tools'
import { Icon } from '@astryxdesign/core/Icon'
import { AgentryMark } from '@/ui/brand/Wordmark'
import { AppLogo } from '@/ui/shared/AppLogo'

/** A brain's logo for a picker row: the agent's own, or Agentry's mark for its own loop (`null`). */
export function brainIcon(brain: Pick<Brain, 'tool'> | null, name = ''): ReactNode {
  return brain === null ? <Icon icon={AgentryMark} color="accent" size="sm" /> : <AppLogo slug={codingLogo(brain.tool)} name={name || brain.tool} size={16} />
}

/** Agentry's own models with its mark, so the closed picker shows who runs the loop. */
export const withAgentryIcon = <T extends object>(options: readonly T[]): Array<T & { icon: ReactNode }> => options.map((option) => ({ ...option, icon: brainIcon(null) }))

/** `brainSections` with each agent's logo on its rows. Generic: used by the default brain, agents and bots. */
export function brainOptions(harnesses: readonly Harness[], current: Brain | null) {
  return brainSections(harnesses, current).map((section) => ({
    ...section,
    options: section.options.map((option) => {
      const brain = parseBrainValue(option.value)
      return brain === undefined ? option : { ...option, icon: brainIcon(brain, section.title) }
    }),
  }))
}
