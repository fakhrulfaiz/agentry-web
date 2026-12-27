/** An external agent's tile: its own colour and letter from its name, with the framework's logo as a small mark on the corner. */
import * as stylex from '@stylexjs/stylex'
import { frameworkLogo } from '@/agents/external'
import { NameTile } from '@/ui/shared/NameTile'

const styles = stylex.create({
  wrap: { position: 'relative', display: 'inline-flex', flexShrink: 0 },
  // Logos are drawn for light pages, so the mark is white in both themes.
  mark: (size: number, out: number) => ({ position: 'absolute', insetBlockEnd: -out, insetInlineEnd: -out, boxSizing: 'border-box', inlineSize: size, blockSize: size, padding: size > 14 ? 2 : 1, borderRadius: Math.round(size * 0.3), backgroundColor: 'white', boxShadow: '0 0 0 1px var(--color-border)', objectFit: 'contain' }),
})

export function ExternalAgentTile({ name, framework, size = 40 }: { name: string; framework: string | undefined; size?: 20 | 32 | 40 }) {
  const logo = frameworkLogo(framework)
  return (
    <span aria-hidden="true" {...stylex.props(styles.wrap)}>
      <NameTile name={name} size={size} />
      {/* eslint-disable-next-line @next/next/no-img-element -- a small local SVG */}
      {logo !== undefined && <img src={`/logos/${logo}.svg`} alt="" {...stylex.props(styles.mark(size === 40 ? 20 : size === 32 ? 17 : 13, size === 20 ? 3 : 4))} />}
    </span>
  )
}
