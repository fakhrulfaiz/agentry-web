// @vitest-environment jsdom
import '../helpers/dom'
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { OAIAgent } from '@/api/types'
import { NewCardDialog } from '@/ui/kanban/CardDialogs'

afterEach(() => cleanup())

it('a card given to one bot does not choose that bot for the next plain New card', () => {
  const agents = [{ id: 'nova', name: 'Nova' }] as OAIAgent[]
  const dialog = (isOpen: boolean, assignee?: string) => (
    <NewCardDialog isOpen={isOpen} {...(assignee === undefined ? {} : { assignee })} agents={agents} isAssigneeRequired onClose={vi.fn()} onCreate={vi.fn()} />
  )
  const { rerender } = render(dialog(true, 'nova'))
  fireEvent.change(screen.getByRole('textbox', { name: /Title/ }), { target: { value: 'Ship' } })
  expect(screen.getByRole('button', { name: 'Create' })).toBeEnabled()
  rerender(dialog(false))
  rerender(dialog(true))
  const create = screen.getByRole('button', { name: 'Create' })
  expect(create.hasAttribute('disabled') || create.getAttribute('aria-disabled') === 'true').toBe(true)
})
