/** Something known only by its name (an external agent, an agent you added), as a small tile: a colour of its own from the name, and its first letter. */
import * as stylex from '@stylexjs/stylex'
import { HUES, type HueName } from '@/ui/brand/palette'

const NAMES = Object.keys(HUES).filter((hue): hue is Exclude<HueName, 'slate'> => hue !== 'slate')

/** The same name always gets the same colour. */
export function hueOfName(name: string): HueName {
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) >>> 0
  return NAMES[hash % NAMES.length]!
}

const styles = stylex.create({
  tile: { display: 'inline-grid', placeItems: 'center', flexShrink: 0, color: 'white', fontWeight: 700, lineHeight: 1, userSelect: 'none' },
  // Darkened a little, so the white letter reads on every hue.
  box: (size: number, radius: number, letter: number, colour: string) => ({ inlineSize: size, blockSize: size, borderRadius: radius, fontSize: letter, backgroundColor: colour }),
})

export function NameTile({ name, size = 20 }: { name: string; size?: 16 | 20 | 24 | 32 | 40 }) {
  const colour = `color-mix(in srgb, ${HUES[hueOfName(name)]} 80%, black)`
  return <span aria-hidden="true" {...stylex.props(styles.tile, styles.box(size, Math.round(size * 0.28), Math.round(size * 0.6), colour))}>{(/[\p{L}\p{N}]/u.exec(name)?.[0] ?? '?').toUpperCase()}</span>
}
