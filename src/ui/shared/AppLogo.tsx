'use client'

/**
 * A connected app's or agent's logo, decorative; falls back to a letter avatar when it fails to load. Logos saved in
 * `public/logos/` (copied from Composio's logo host, checked to be plain SVG) load from Agentry itself; any other slug
 * loads from Composio's logo host.
 */
import { Avatar } from '@astryxdesign/core/Avatar'
import { radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useState } from 'react'
import { logoUrl } from '@/connectors/catalog'

/**
 * Slugs with a saved copy in `public/logos/<slug>.svg`. The browser marks (chrome, brave, firefox) are Simple Icons (CC0)
 * filled with the brand colour, opencode is too (its own black); edge and chromium are simplified marks drawn here (Composio and Simple Icons have neither).
 */
const SAVED = new Set(['claude', 'openai', 'gemini', 'cursor', 'grok', 'openclaw', 'opencode', 'chrome', 'edge', 'brave', 'firefox', 'chromium'])

// Logos are drawn for light pages, so they sit on a white tile in both themes.
const styles = stylex.create({
  tile: { display: 'inline-flex', flexShrink: 0, padding: 3, borderRadius: radiusVars['--radius-inner'], backgroundColor: 'white' },
})

export function AppLogo({ slug, name, size = 20 }: { slug: string; name: string; size?: 16 | 20 | 24 | 32 | 40 }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <Avatar name={name} size={size} tooltip={false} />
  return (
    <span {...stylex.props(styles.tile)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- external logo host; next/image does not apply */}
      <img
        src={SAVED.has(slug) ? `/logos/${slug}.svg` : logoUrl(slug)}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        style={{ objectFit: 'contain' }}
      />
    </span>
  )
}
