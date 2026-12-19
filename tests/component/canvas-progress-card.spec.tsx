// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { CanvasProgressCard } from '@/ui/chat/CanvasProgressCard'

afterEach(cleanup)

test('shows the live step', () => {
  render(<CanvasProgressCard label="Selecting A1:J10" live />)
  expect(screen.getByText('Selecting A1:J10')).toBeTruthy()
})
