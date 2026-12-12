// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { ReplayPlayer } from '@/ui/preview/ReplayPlayer'

afterEach(() => cleanup())

describe('replay player', () => {
  it('jumps the video to a step when it is clicked, and changes speed', async () => {
    const user = userEvent.setup()
    render(<ReplayPlayer videoUrl="/v.mp4" title="Sign in" steps={[
      { t: 3, kind: 'open', text: 'Opened github.com/login' },
      { t: 12, kind: 'click', text: 'Clicked Sign in', x: 10, y: 20 },
    ]} />)
    const video = screen.getByTestId('replay-video') as HTMLVideoElement
    await user.click(screen.getByText('Clicked Sign in'))
    expect(video.currentTime).toBe(12)
    await user.click(screen.getByRole('button', { name: '2×' }))
    expect(video.playbackRate).toBe(2)
  })
})
