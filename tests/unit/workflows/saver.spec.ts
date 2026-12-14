import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/client'
import { createSaver } from '@/workflows/saver'

const doc = (title: string) => ({ title, graph: { nodes: [], edges: [] } })

describe('autosave', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('waits for a pause, sends one save at a time and carries the revision on', async () => {
    let release!: () => void
    const save = vi.fn(async (_doc: unknown, base: number) => { await new Promise<void>((resolve) => { release = resolve }); return base + 1 })
    const saver = createSaver({ revision: 1, save, onState: () => undefined })
    saver.change(doc('a'))
    saver.change(doc('ab'))
    await vi.advanceTimersByTimeAsync(800)
    saver.change(doc('abc'))
    await vi.advanceTimersByTimeAsync(800)
    expect(save).toHaveBeenCalledTimes(1)
    release()
    await vi.advanceTimersByTimeAsync(0)
    expect(save).toHaveBeenLastCalledWith(doc('abc'), 2)
    release()
    expect(await saver.flush()).toBe(true)
  })

  it('stops at a conflict instead of overwriting', async () => {
    const states: string[] = []
    const save = vi.fn(async () => { throw new ApiError(409, 'revision_conflict', 'changed') })
    const saver = createSaver({ revision: 1, save, onState: (state) => states.push(state) })
    saver.change(doc('a'))
    expect(await saver.flush()).toBe(false)
    saver.change(doc('b'))
    await vi.advanceTimersByTimeAsync(2000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(states.at(-1)).toBe('conflict')
  })
})
