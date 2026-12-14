// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../helpers/dom'
import { api } from '@/api/client'
import { WorkflowsPage } from '@/ui/workflows/WorkflowsPage'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('the workflows list', () => {
  it('deletes a workflow after asking', async () => {
    vi.spyOn(api, 'listWorkflows').mockResolvedValue({ object: 'list', data: [{ id: 'wf_1', title: 'Nightly', steps: 2, updated_at: 1, last_run: null }] } as never)
    const remove = vi.spyOn(api, 'deleteWorkflow').mockResolvedValue({} as never)
    const user = userEvent.setup()
    render(<WorkflowsPage />)
    await user.click(await screen.findByRole('button', { name: 'Options for Nightly' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    expect(remove).not.toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    expect(remove).toHaveBeenCalledWith('wf_1')
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Nightly' })).toBeNull())
  })
})
