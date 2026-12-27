import { describe, expect, it } from 'vitest'
import { isAllowed } from '@/server/allowlist'

const WF = `/agents/workflows/wf_${'a'.repeat(32)}`
const RUN = `${WF}/runs/wr_${'b'.repeat(32)}`
const STEP = `ws_${'c'.repeat(32)}`

describe('workflow allow-list', () => {
  it.each([
    ['GET', '/agents/workflows/features'],
    ['GET', '/agents/workflows'],
    ['POST', '/agents/workflows'],
    ['GET', WF],
    ['PUT', WF],
    ['DELETE', WF],
    ['POST', `${WF}/pause`],
    ['POST', `${WF}/triggers/n_1/reset-hook`],
    ['POST', `${WF}/files`],
    ['GET', `${WF}/versions`],
    ['POST', `${WF}/versions/wv_${'d'.repeat(32)}/restore`],
    ['GET', `${WF}/runs`],
    ['POST', `${WF}/runs`],
    ['GET', RUN],
    ['POST', `${RUN}/cancel`],
    ['POST', `${RUN}/steps/${STEP}/retry`],
    ['POST', `${RUN}/steps/${STEP}/decision`],
    ['GET', `${WF}/steps/${STEP}`],
    ['POST', `${WF}/steps/n_1/run`],
  ])('allows %s %s', (method, path) => {
    expect(isAllowed(method, path)).toBe(true)
  })

  it.each([
    ['PUT', `${WF}/runs`],
    ['GET', '/agents/workflows/not_a_workflow'],
    ['GET', `${WF}/secrets`],
    ['POST', '/agents/workflows/features'],
  ])('refuses %s %s', (method, path) => {
    expect(isAllowed(method, path)).toBe(false)
  })
})
