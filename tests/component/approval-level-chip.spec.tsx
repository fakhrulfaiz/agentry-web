// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api/client'
import { ApprovalsSetting } from '@/ui/shared/ApprovalsSetting'
import { ApprovalLevelChip } from '@/ui/shared/ApprovalLevelChip'
import { describeAllowKey } from '@/approvals/levels'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('ApprovalLevelChip', () => {
  it('posts the chosen level for this chat, and null for the agent setting', async () => {
    const user = userEvent.setup()
    const set = vi.spyOn(api, 'setSessionApprovalMode').mockResolvedValue({ approval_mode: 'full' } as never)
    render(<ApprovalLevelChip sessionId="sess_1" mode="ask" />)
    await user.click(screen.getByRole('combobox', { name: /Approvals for this chat/u }))
    await user.click(await screen.findByRole('option', { name: /Full access/u }))
    await waitFor(() => expect(set).toHaveBeenCalledWith('sess_1', 'full'))
    set.mockResolvedValue({ approval_mode: 'ask' } as never)
    await user.click(screen.getByRole('combobox', { name: /Approvals for this chat/u }))
    await user.click(await screen.findByRole('option', { name: /Use agent's setting/u }))
    await waitFor(() => expect(set).toHaveBeenLastCalledWith('sess_1', null))
  })
})

describe('ApprovalsSetting', () => {
  it('changes the level, lists remembered keys readably and removes one', async () => {
    const user = userEvent.setup()
    const onMode = vi.fn()
    const onAlwaysAllow = vi.fn()
    render(<ApprovalsSetting mode="ask" alwaysAllow={['cmd:npm test', 'tool:grep']} onMode={onMode} onAlwaysAllow={onAlwaysAllow} />)
    await user.click(screen.getByRole('button', { name: 'Full access' }))
    expect(onMode).toHaveBeenCalledWith('full')
    expect(screen.getByText('Run `npm test`')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove grep' }))
    expect(onAlwaysAllow).toHaveBeenCalledWith(['cmd:npm test'])
  })

  it('shows the empty state', () => {
    render(<ApprovalsSetting mode="ask" alwaysAllow={[]} onMode={vi.fn()} onAlwaysAllow={vi.fn()} />)
    expect(screen.getByText('Nothing yet. Use Always allow on an approval card.')).toBeInTheDocument()
  })
})

describe('describeAllowKey', () => {
  it('reads keys in plain words', () => {
    expect(describeAllowKey('composio:GMAIL_SEND_EMAIL')).toBe('Gmail: send email')
    expect(describeAllowKey('tool:x')).toBe('x')
    expect(describeAllowKey('tool:apply_patch@workspace-write')).toBe('apply_patch (workspace-write)')
    expect(describeAllowKey('composio:GMAIL_SEND_EMAIL, composio:SLACK_POST')).toBe('Gmail: send email, Slack: post')
  })
})
