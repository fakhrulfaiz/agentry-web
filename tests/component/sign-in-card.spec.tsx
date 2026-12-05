// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OAIApprovalAction } from '@/api/types'
import { ApprovalCard } from '@/ui/chat/ApprovalCard'
import { SignInHandoffContext } from '@/ui/chat/sign-in-handoff'

afterEach(cleanup)

const action: OAIApprovalAction = {
  type: 'approval', id: 'appr_1', kind: 'tool_approval', options: ['approve', 'deny'], tool_name: 'request_sign_in',
  prompt: 'Ada needs you to sign in to GitHub: It needs a code from your phone.\nhttps://github.com/login',
}

describe('sign-in card', () => {
  it('names the agent and site, and Take control, Done and Skip answer', async () => {
    const user = userEvent.setup()
    const answer = vi.fn(async () => undefined)
    const take = vi.fn()
    render(<SignInHandoffContext.Provider value={take}><ApprovalCard action={action} answer={answer} /></SignInHandoffContext.Provider>)
    expect(screen.getByText('Ada needs to sign in to GitHub')).toBeInTheDocument()
    expect(screen.getByText('It needs a code from your phone.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Take control' }))
    expect(take).toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(answer).toHaveBeenCalledWith('appr_1', { decision: 'approve' })
  })

  it('Skip denies, and without a screen to open there is no Take control', async () => {
    const user = userEvent.setup()
    const answer = vi.fn(async () => undefined)
    render(<ApprovalCard action={action} answer={answer} />)
    expect(screen.queryByRole('button', { name: 'Take control' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Skip' }))
    expect(answer).toHaveBeenCalledWith('appr_1', { decision: 'deny' })
  })

  describe('with a login offer', () => {
    const offer = (extra = ''): OAIApprovalAction => ({ ...action, prompt: `Ada needs you to sign in to MaraEPS: Needs your account.\nhttps://app.maraeps.com/login\nLogin: MARAEPS_LOGIN for app.maraeps.com${extra}` })

    it('shows both choices; Sign in myself then Done approves', async () => {
      const user = userEvent.setup()
      const answer = vi.fn(async () => undefined)
      render(<ApprovalCard action={offer()} answer={answer} />)
      expect(screen.getByLabelText('Sign in myself')).toBeChecked()
      expect(screen.getByLabelText('Let Ada sign in')).not.toBeChecked()
      await user.click(screen.getByRole('button', { name: 'Done' }))
      expect(answer).toHaveBeenCalledWith('appr_1', { decision: 'approve' })
    })

    it('Let Ada sign in posts the login to the vault route, then approves without the values', async () => {
      const user = userEvent.setup()
      const fetchMock = vi.fn(async () => Response.json({ object: 'vault.request.answered' }))
      vi.stubGlobal('fetch', fetchMock)
      const answer = vi.fn(async () => undefined)
      render(<ApprovalCard action={offer()} answer={answer} />)
      await user.click(screen.getByLabelText('Let Ada sign in'))
      await user.type(screen.getByLabelText('Username'), 'fakhrul')
      await user.type(screen.getByLabelText('Password'), 'pw-secret-1')
      await user.click(screen.getByLabelText('Use for this chat only'))
      await user.click(screen.getByRole('button', { name: 'Give login' }))
      await waitFor(() => expect(answer).toHaveBeenCalledWith('appr_1', { decision: 'approve' }))
      const post = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
      expect(post[0]).toBe('/api/agentry/agents/vault/requests/appr_1')
      expect(JSON.parse(String(post[1].body))).toEqual({ scope: 'chat', username: 'fakhrul', password: 'pw-secret-1' })
      expect(JSON.stringify(answer.mock.calls)).not.toContain('pw-secret')
    })

    it('a retry says so, prefills the username and preselects giving a login', () => {
      render(<ApprovalCard action={offer(' (retry, as fakhrul)')} answer={vi.fn(async () => undefined)} />)
      expect(screen.getByText("That login didn't work on MaraEPS. Check it and try again, or sign in yourself.")).toBeInTheDocument()
      expect(screen.getByLabelText('Username')).toHaveValue('fakhrul')
      expect(screen.getByLabelText('Password')).toHaveValue('')
      expect(screen.getByLabelText('Let Ada sign in')).toBeChecked()
    })
  })
})
