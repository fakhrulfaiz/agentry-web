'use client'

/**
 * A connected app's or agent's logo, decorative; falls back to a letter avatar when it fails to load. Logos saved in
 * `public/logos/` (copied from Composio's logo host, checked to be plain SVG) load from Agentry itself; any other slug
 * loads from Composio's logo host.
 */
import { Avatar } from '@astryxdesign/core/Avatar'
import { useState } from 'react'
import { logoUrl } from '@/connectors/catalog'

/** Slugs with a saved copy in `public/logos/<slug>.svg`. */
const SAVED = new Set(['claude', 'openai', 'gemini', 'cursor', 'grok', 'openclaw'])

export function AppLogo({ slug, name, size = 20 }: { slug: string; name: string; size?: 16 | 20 | 24 | 32 | 40 }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <Avatar name={name} size={size} tooltip={false} />
  return (
    // eslint-disable-next-line @next/next/no-img-element -- external logo host; next/image does not apply
    <img
      src={SAVED.has(slug) ? `/logos/${slug}.svg` : logoUrl(slug)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={{ flex: 'none', objectFit: 'contain' }}
    />
  )
}
