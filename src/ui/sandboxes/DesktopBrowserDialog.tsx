'use client'

/** Changes a desktop's browser (and its Firefox extra); it applies the next time the desktop starts. */
import { type FormEvent, useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { AllowedBrowser, DesktopBrowserId, SandboxEnvironment } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'
import { Banner } from '@astryxdesign/core/Banner'
import { BrowserChoice } from './BrowserChoice'

/** A desktop's own choice, from its environment (absent is Chromium). */
export function chosenBrowser(env: Pick<SandboxEnvironment, 'provider_metadata'>): { browser: DesktopBrowserId; firefox: boolean } {
  const b = env.provider_metadata?.['desktop_browser']
  return { browser: b === 'chrome' || b === 'edge' || b === 'brave' ? b : 'chromium', firefox: env.provider_metadata?.['desktop_firefox'] === '1' }
}

export function DesktopBrowserDialog({ environment, allowed, onClose, onChanged }: {
  environment: SandboxEnvironment | null
  allowed: readonly AllowedBrowser[] | null
  onClose(): void
  onChanged(updated: SandboxEnvironment): void
}) {
  const [browser, setBrowser] = useState<DesktopBrowserId>('chromium')
  const [firefox, setFirefox] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!environment) return
    const c = chosenBrowser(environment)
    setBrowser(c.browser); setFirefox(c.firefox); setError(null)
  }, [environment])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!environment || saving) return
    setSaving(true)
    try {
      onChanged(await api.setDesktopChoice(environment.id, { browser, firefox }))
      onClose()
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not change the browser.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog isOpen={environment !== null} onClose={onClose} width={480} title="Browser" subtitle="Which browser this desktop uses." note="Applies the next time it starts." onSubmit={(e) => void save(e)} action={{ label: 'Save', isLoading: saving }} isBusy={saving}>
      {error !== null && <Banner status="error" title={error} />}
      <BrowserChoice browser={browser} firefox={firefox} allowed={allowed} onBrowser={setBrowser} onFirefox={setFirefox} />
    </FormDialog>
  )
}
