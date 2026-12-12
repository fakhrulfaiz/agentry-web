/**
 * The Agentry theme: astryx `theme-neutral` re-coloured to the user's tweakcn palette (2026-12-08):
 * deep blue on cool paper with a white sidebar in light mode, near-black in dark mode, 0.5rem corners,
 * raised buttons, Inter for text and headings, JetBrains Mono for code.
 *
 * This is the source; `pnpm exec astryx theme build src/ui/theme/brand.ts --out src/ui/theme/agentry.css`
 * writes the prebuilt `agentry.css` / `agentry.js` / `agentry.d.ts` that the app
 * loads (built themes paint on first render, with no runtime style injection).
 * Rebuild after editing this file or upgrading astryx.
 */
import { defineTheme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral'

/** Fonts loaded by `app/layout.tsx` through next/font (`--font-sans`, `--font-mono`). */
const SANS = 'var(--font-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
const MONO = 'var(--font-mono), ui-monospace, "SF Mono", Menlo, Consolas, monospace'

/** Palette as [light, dark]. Change colours here; the names follow tweakcn's. */
const BACKGROUND: [string, string] = ['#f3f5fb', '#050505']
const SHELL: [string, string] = ['#ffffff', '#050505']
const FOREGROUND: [string, string] = ['#010101', '#fafafa']
const CARD: [string, string] = ['#ffffff', '#0a0a0a']
const POPOVER: [string, string] = ['#ffffff', '#171717']
const PRIMARY: [string, string] = ['#19398d', '#6a8dd8']
const PRIMARY_FOREGROUND: [string, string] = ['#f3f5f9', '#0a0a0a']
/** A wash of the primary, for selected and highlighted backgrounds. */
const PRIMARY_MUTED: [string, string] = ['#e3e8f6', '#1c2742']
const SECONDARY: [string, string] = ['#0a0a0a', '#171717']
const SECONDARY_FOREGROUND: [string, string] = ['#f5f7fb', '#fafafa']
const MUTED: [string, string] = ['#f5f5f5', '#262626']
const MUTED_FOREGROUND: [string, string] = ['#454545', '#a1a1a1']
const DESTRUCTIVE: [string, string] = ['#9b0033', '#cd6e7b']
/** Near-black on the dark red: white there reads at only 3:1. */
const DESTRUCTIVE_FOREGROUND: [string, string] = ['#ffffff', '#0a0a0a']
const BORDER: [string, string] = ['#e3e3e3', '#282828']
const INPUT: [string, string] = ['#ffffff', '#121212']

const pair = ([light, dark]: [string, string]) => `light-dark(${light}, ${dark})`

/** Raised buttons: a lit top edge over a short cast shadow. Pressed, they sit down. */
const RAISED = {
  boxShadow: 'inset 0 1px 0 rgb(255 255 255 / 0.14), 0 1px 2px rgb(16 24 48 / 0.28), 0 3px 6px -2px rgb(16 24 48 / 0.24)',
  ':active': { boxShadow: 'inset 0 1px 2px rgb(0 0 0 / 0.3)' },
}
const SOFT_SHADOW = '0 1px 2px 0 rgb(26 33 55 / 0.06), 0 2px 4px -1px rgb(26 33 55 / 0.06)'

/** Fields and selects: the input surface with a faint inner shadow. */
const FIELD = { borderRadius: 'var(--radius-element)', backgroundColor: pair(INPUT) }

/** Buttons keep their full label in a crowded row (a header beside long text): the text beside them wraps instead. */
const NO_SHRINK = { flexShrink: '0' }

export const agentryTheme = defineTheme({
  name: 'agentry',
  extends: neutralTheme,
  tokens: {
    '--color-accent': PRIMARY,
    '--color-on-accent': PRIMARY_FOREGROUND,
    '--color-icon-accent': PRIMARY,
    '--color-text-accent': PRIMARY,
    '--color-accent-muted': PRIMARY_MUTED,
    // The shell paints the sidebar with `body` and the page with `surface`: a white sidebar beside cool paper.
    '--color-background-body': SHELL,
    '--color-background-card': CARD,
    '--color-background-popover': POPOVER,
    '--color-background-surface': BACKGROUND,
    '--color-background-muted': MUTED,
    '--color-border': BORDER,
    '--color-text-primary': FOREGROUND,
    '--color-text-secondary': MUTED_FOREGROUND,
    '--color-icon-primary': FOREGROUND,
    '--color-icon-secondary': MUTED_FOREGROUND,
    '--color-error': DESTRUCTIVE,
    '--color-on-error': DESTRUCTIVE_FOREGROUND,
    '--radius-inner': '0.375rem',
    '--radius-element': '0.5rem',
    '--radius-container': '0.75rem',
    '--radius-chat': '1rem',
    '--radius-page': '1rem',
    '--font-family-body': SANS,
    '--font-family-heading': SANS,
    '--font-family-code': MONO,
  },
  components: {
    'text-input': { base: FIELD },
    'text-area': { base: FIELD },
    selector: { base: FIELD },
    typeahead: { base: FIELD },
    button: {
      base: NO_SHRINK,
      'variant:primary': RAISED,
      'variant:secondary': { ...RAISED, backgroundColor: pair(SECONDARY), color: pair(SECONDARY_FOREGROUND), '--color-icon-primary': pair(SECONDARY_FOREGROUND), '--color-text-primary': pair(SECONDARY_FOREGROUND) },
      'variant:destructive': { ...RAISED, backgroundColor: pair(DESTRUCTIVE), color: pair(DESTRUCTIVE_FOREGROUND) },
    },
    card: { base: { boxShadow: SOFT_SHADOW } },
    dialog: { base: { backgroundColor: pair(POPOVER) } },
  },
})

export default agentryTheme
