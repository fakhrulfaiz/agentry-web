import { cookies } from 'next/headers'
import type { ReactNode } from 'react'
import { getConfig } from '@/config/env'
import { requirePageSession } from '@/server/require-auth'
import { MODEL_COOKIE } from '@/ui/chat/model-cookie'
import { Shell } from '@/ui/shell/Shell'
import { parseThemeMode, THEME_COOKIE } from '@/ui/theme/theme-cookie'

// Reads the session cookie on every request; signed-out visits go to /login.
export const dynamic = 'force-dynamic'

function decodeCookie(value: string | undefined): string | null {
  if (!value) return null
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { identity, csrf } = await requirePageSession()
  const jar = await cookies()
  const settings = {
    theme: parseThemeMode(jar.get(THEME_COOKIE)?.value),
    model: decodeCookie(jar.get(MODEL_COOKIE)?.value),
    // API-key sessions do not reliably include the key's roles; the API still enforces agentry-admin on writes.
    canConfigureChannels: getConfig().auth === 'apikey' || identity.roles.includes('agentry-admin'),
  }
  return (
    <>
      {/* The API client reads this token and sends it as `x-agentry-csrf`; it is not a credential. */}
      <meta name="agentry-csrf" content={csrf} />
      <Shell identity={identity} settings={settings}>{children}</Shell>
    </>
  )
}
