// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OwnComputer, OwnComputerList, SandboxServiceList } from '@/api/types'
import { describeAllowKey } from '@/approvals/levels'
import { computerToolTitle } from '@/chat/computer-tools'
import { isAllowed } from '@/server/allowlist'

const apiMock = vi.hoisted(() => ({ listOwnComputers: vi.fn(), createComputerCode: vi.fn(), stopOwnComputer: vi.fn(), removeOwnComputer: vi.fn() }))
vi.mock('@/api/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/client')>()), api: apiMock }))
vi.mock('@/chat/use-conversation', () => ({ goToLogin: vi.fn() }))
vi.mock('@/ui/page-cache', async () => {
  const { useState } = await import('react')
  return { useCachedState: () => useState(null) }
})

const { ComputersSection } = await import('@/ui/sandboxes/ComputersSection')
const { addressProblem } = await import('@/ui/sandboxes/ConnectComputerDialog')

const laptop: OwnComputer = { id: 'cmp_a1', name: 'Work laptop', connected: true, windows: [{ id: 'win_1', title: 'Budget.xlsx', app: 'Excel', minimized: false }], created_at: 1, service_id: 'default' }
const list = (data: OwnComputer[], more: Partial<OwnComputerList> = {}): OwnComputerList => ({ object: 'list', can_connect: true, away: [], data, ...more })
const services = (here: SandboxServiceList['here']): SandboxServiceList => ({ object: 'list', here, default_id: 'default', can_manage: true, data: [] })

beforeEach(() => { for (const fn of Object.values(apiMock)) fn.mockReset() })
afterEach(cleanup)

describe('your computers', () => {
  it('shows what each shares, stops the sharing, and asks before removing', async () => {
    const user = userEvent.setup()
    apiMock.listOwnComputers.mockResolvedValue(list([laptop]))
    render(<ComputersSection services={services('server')} />)
    expect(await screen.findByText('Budget.xlsx')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Work laptop' })).toHaveAttribute('href', '/sandboxes/own/cmp_a1')
    expect(screen.queryByText('This computer')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'More options for Work laptop' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Stop sharing' }))
    await waitFor(() => expect(apiMock.stopOwnComputer).toHaveBeenCalledWith('cmp_a1'))
    await user.click(screen.getByRole('button', { name: 'More options for Work laptop' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Remove' }))
    expect(apiMock.removeOwnComputer).not.toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(apiMock.removeOwnComputer).toHaveBeenCalledWith('cmp_a1'))
  })

  it('stays away without a sandbox service or with an older API', async () => {
    apiMock.listOwnComputers.mockResolvedValueOnce(list([], { can_connect: false })).mockRejectedValueOnce(new Error('404'))
    const { container, unmount } = render(<ComputersSection services={null} />)
    await waitFor(() => expect(apiMock.listOwnComputers).toHaveBeenCalledTimes(1))
    expect(container).toBeEmptyDOMElement()
    unmount()
    const older = render(<ComputersSection services={null} />)
    await waitFor(() => expect(apiMock.listOwnComputers).toHaveBeenCalledTimes(2))
    expect(older.container).toBeEmptyDOMElement()
  })

  it('gives the address and a code, and says what would stop it', async () => {
    const user = userEvent.setup()
    apiMock.listOwnComputers.mockResolvedValue(list([]))
    apiMock.createComputerCode.mockResolvedValue({ code: 'ABCD-1234', expires_at: Math.floor(Date.now() / 1000) + 600, service_id: 'default', address: 'http://192.168.1.5:3090', tools: false })
    render(<ComputersSection services={services('computer')} here={[<p key="here">This computer</p>]} />)
    expect(await screen.findByText('This computer')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Connect a computer' }))
    expect(await screen.findByText('ABCD-1234')).toBeInTheDocument()
    expect(screen.getByText(/needs an https address/)).toBeInTheDocument()
    expect(screen.getByText(/older version/)).toBeInTheDocument()
    expect(addressProblem('https://pc.example.ts.net:8443')).toBeNull()
    expect(addressProblem('http://127.0.0.1:3090')).toMatch(/^Only the computer/)
  })

  it('says where the work was done', () => {
    expect(computerToolTitle('mcp__computer__computer_click', undefined)).toBe('Your computer: clicking')
    expect(computerToolTitle('mcp__computer_2__computer_click', 'On Work laptop: Budget (1).xlsx (Excel), picture 800x600\n\nmore')).toBe('On Work laptop · Budget (1).xlsx: clicked')
    expect(computerToolTitle('mcp__computer__computer_read', [{ type: 'text', text: 'On Work laptop: Mail (Outlook)' }])).toBe('On Work laptop · Mail: read')
    expect(computerToolTitle('mcp__desktop__desktop_click', 'x')).toBeNull()
    expect(describeAllowKey('computer:cmp_a1:Work, home laptop')).toBe('Use Work, home laptop')
  })

  it('reaches only these routes', () => {
    expect(isAllowed('GET', '/agents/computers')).toBe(true)
    expect(isAllowed('POST', '/agents/computers/codes')).toBe(true)
    expect(isAllowed('DELETE', '/agents/computers/cmp_a1')).toBe(true)
    expect(isAllowed('DELETE', '/agents/computers/..')).toBe(false)
    expect(isAllowed('POST', '/agents/computers/cmp_a1')).toBe(false)
  })
})
