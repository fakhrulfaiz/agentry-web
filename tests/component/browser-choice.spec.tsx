// @vitest-environment jsdom
import '../helpers/dom'
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { BrowserChoice } from '@/ui/sandboxes/BrowserChoice'
import { DESKTOP_IMAGE, templateBody, type TemplateForm } from '@/ui/sandboxes/format'

describe('BrowserChoice', () => {
  it('shows each browser with its logo, picks an allowed one and disables the rest with a reason', async () => {
    const onBrowser = vi.fn()
    const { container } = render(<BrowserChoice browser="chromium" firefox={false} allowed={['brave']} onBrowser={onBrowser} onFirefox={() => {}} />)
    const logos = [...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))
    for (const slug of ['chromium', 'chrome', 'edge', 'brave', 'firefox']) expect(logos).toContain(`/logos/${slug}.svg`)
    expect(screen.getByRole('checkbox', { name: 'Google Chrome' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('checkbox', { name: 'Firefox' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getAllByText('Not allowed by your admin')).toHaveLength(3)
    await userEvent.setup().click(screen.getByRole('checkbox', { name: 'Brave' }))
    expect(onBrowser).toHaveBeenCalledWith('brave')
  })
})

describe('templateBody browser', () => {
  const form: TemplateForm = { name: 'D', provider: 'sandbox', image: '', system: '', python: '', npm: '', setup: '', env: '', networkMode: 'open', sites: '', isolation: 'standard', cpus: '', memoryGb: '', browser: 'edge', firefox: true }
  const fields = ['image', 'env']
  it('carries the browser only for the desktop image', () => {
    expect(templateBody({ ...form, image: DESKTOP_IMAGE }, fields)).toMatchObject({ body: { desktop_browser: 'edge', desktop_firefox: true } })
    const plain = templateBody({ ...form, image: 'python:3.13' }, fields)
    expect('body' in plain && 'desktop_browser' in plain.body).toBe(false)
  })
})
