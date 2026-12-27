import type { Metadata } from 'next'
import { Inter, JetBrains_Mono } from 'next/font/google'
import { cookies } from 'next/headers'
import type { ReactNode } from 'react'
import { AppTheme } from '@/ui/theme/AppTheme'
import { parseThemeMode, THEME_COOKIE } from '@/ui/theme/theme-cookie'
import './globals.css'

/** Inter for text and headings, JetBrains Mono for code. */
const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' })

export const metadata: Metadata = {
  title: 'Agentry',
  description: 'Chat with Agentry agents',
  appleWebApp: { capable: true, title: 'Agentry', statusBarStyle: 'default' },
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const mode = parseThemeMode((await cookies()).get(THEME_COOKIE)?.value)
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <AppTheme mode={mode}>{children}</AppTheme>
      </body>
    </html>
  )
}
