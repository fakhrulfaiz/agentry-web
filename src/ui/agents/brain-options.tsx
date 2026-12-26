import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'
import { brainName, isOutside, type Brain } from '@/coding/brain'
import { codingLogo } from '@/coding/tools'
import { Icon } from '@astryxdesign/core/Icon'
import { AgentryMark } from '@/ui/brand/Wordmark'
import { AppLogo } from '@/ui/shared/AppLogo'
import { NameTile } from '@/ui/shared/NameTile'

// As wide as a logo on its white tile, so names line up whatever the brain; lower than it, so a field keeps its height.
const styles = stylex.create({ slot: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, inlineSize: 22, blockSize: 18 } })

/** A brain's logo for a picker row: the agent's own, a tile with its letter for one without (an external agent, one you added), or Agentry's mark for its own loop (`null`). */
export function brainIcon(brain: Brain | null, name = ''): ReactNode {
  return (
    <span aria-hidden="true" {...stylex.props(styles.slot)}>
      {brain === null ? <Icon icon={AgentryMark} color="accent" size="sm" />
        : isOutside(brain) || brain.tool.startsWith('custom:') ? <NameTile name={name || brainName(brain, [])} />
          : <AppLogo slug={codingLogo(brain.tool)} name={name || brain.tool} size={16} />}
    </span>
  )
}
