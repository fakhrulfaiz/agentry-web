// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ usePathname: () => '/plugins' }))

import { api } from '@/api/client'
import type { WorkflowNode } from '@/api/types'
import { AddonsPanel } from '@/ui/plugins/AddonsPanel'
import { StepSettings } from '@/ui/workflows/StepSettings'
import { addonFields } from '@/workflows/graph'
import { tracepage } from '../fixtures/addon'

const page = (data: unknown[]) => ({ object: 'list', data }) as never
beforeEach(() => { vi.spyOn(api, 'listAddons').mockResolvedValue(page([tracepage])) })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('adds an add-on by its address and key, and says why one is refused', async () => {
  const add = vi.spyOn(api, 'addAddon').mockRejectedValueOnce(new Error('The key was not accepted')).mockResolvedValue(tracepage)
  render(<AddonsPanel />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add an add-on' }))
  await userEvent.type(screen.getByLabelText('Address'), 'http://127.0.0.1:8765')
  await userEvent.type(screen.getByLabelText('Key'), 'tp_fake')
  await userEvent.click(screen.getByRole('button', { name: 'Add' }))
  expect(await screen.findByText('The key was not accepted')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(screen.queryByLabelText('Key')).not.toBeInTheDocument())
  expect(add).toHaveBeenLastCalledWith({ address: 'http://127.0.0.1:8765', key: 'tp_fake' })
})

it('switches one off', async () => {
  const update = vi.spyOn(api, 'updateAddon').mockResolvedValue({ ...tracepage, enabled: false })
  render(<AddonsPanel />)
  await userEvent.click(await screen.findByRole('switch', { name: 'Tracepage on' }))
  expect(update).toHaveBeenCalledWith(tracepage.id, { enabled: false })
})

it('draws the fields the add-on names, and says when it is gone', () => {
  const node: WorkflowNode = { id: 'n', kind: 'addon', at: { x: 0, y: 0 }, fields: addonFields(tracepage, tracepage.manifest.nodes[0]!) }
  const settings = { node, workflowId: 'wf', agents: [], nextDue: null, hookUrl: undefined, onNewHook: () => {}, onChange: () => {} }
  const { rerender } = render(<StepSettings {...settings} addons={[tracepage]} />)
  expect(screen.getByText('App *')).toBeInTheDocument()
  expect(screen.getByText('File *')).toBeInTheDocument()
  expect(screen.getByLabelText('Limit')).toHaveValue('5')
  rerender(<StepSettings {...settings} addons={[]} />)
  expect(screen.getByText('Its add-on is not there.')).toBeInTheDocument()
})
