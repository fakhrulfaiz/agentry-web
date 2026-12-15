// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Notice } from '@/ui/chat/Notice'

const view = (level: 'failed' | 'interrupted') => ({ kind: 'notice' as const, id: 'n1', level, message: 'x' })

describe('Notice', () => {
  afterEach(cleanup)

  it('offers Continue, not Retry, for a turn a restart cut off', () => {
    const onContinue = vi.fn()
    render(<Notice view={view('interrupted')} onRetry={() => {}} onContinue={onContinue} />)
    expect(screen.queryByText('Retry')).toBeNull()
    fireEvent.click(screen.getByText('Continue'))
    expect(onContinue).toHaveBeenCalledOnce()
  })

  it('keeps Retry for a failed turn', () => {
    render(<Notice view={view('failed')} onRetry={() => {}} onContinue={() => {}} />)
    expect(screen.getByText('Retry')).toBeTruthy()
    expect(screen.queryByText('Continue')).toBeNull()
  })
})
