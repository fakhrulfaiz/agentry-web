// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => ({ answers: new Map<string, unknown>(), made: [] as Array<[string, unknown]> }))
vi.mock('@/ui/shared/choose-folder', () => ({
  desktopCall: async (name: string, arg?: unknown) => { calls.made.push([name, arg]); return calls.answers.get(name) },
}))
import { ScreenView } from '@/ui/preview/ScreenView'

afterEach(() => { cleanup(); calls.made.length = 0; calls.answers.clear() })

describe('This computer\'s screen beside a chat', () => {
  it('shows the picture the app took, says when a bot uses it, and stops bots', async () => {
    calls.answers.set('screen-frame', { image: 'data:image/jpeg;base64,AAA', width: 1600, height: 1000, busy: true, stopped: false })
    calls.answers.set('screen-stop', { ok: true, stopped: true })
    render(<ScreenView />)
    expect(await screen.findByRole('img', { name: 'This computer\'s screen' })).toHaveAttribute('src', 'data:image/jpeg;base64,AAA')
    expect(screen.getByText('A bot is using it')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Stop bots' }))
    expect(calls.made).toContainEqual(['screen-stop', true])
    await waitFor(() => expect(screen.getByRole('button', { name: 'Let bots use it' })).toBeInTheDocument())
  })

  it('says so where the screen cannot be shown (Wayland)', async () => {
    calls.answers.set('screen-frame', { error: 'unsupported' })
    render(<ScreenView />)
    expect(await screen.findByText('This screen cannot be shown here')).toBeInTheDocument()
  })
})
