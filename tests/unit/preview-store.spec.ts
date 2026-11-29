import { describe, expect, it } from 'vitest'
import { closeFiles, closeTab, initialState, openFile, openTerminal, pinTab, setWidth, showFiles } from '@/preview/store'

describe('preview store', () => {
  it('opens a file, replacing the unpinned tab', () => {
    let s = openFile(initialState(), 'a.md')
    expect(s.open).toBe(true)
    expect(s.tabs).toEqual([{ path: 'a.md', pinned: false }])
    expect(s.active).toBe('a.md')
    s = openFile(s, 'b.py')
    expect(s.tabs).toEqual([{ path: 'b.py', pinned: false }])
  })
  it('appends after a tab is pinned; closing falls back to Files when its tab is open, else Start', () => {
    let s = pinTab(openFile(showFiles(initialState()), 'a.md'), 'a.md')
    s = openFile(s, 'b.py')
    expect(s.tabs.map((t) => t.path)).toEqual(['a.md', 'b.py'])
    s = closeTab(s, 'b.py')
    expect(s.active).toBe('files')
    expect(closeTab(openFile(initialState(), 'c.md'), 'c.md').active).toBe('start')
  })
  it('Files is a tab: showFiles opens it, closeFiles removes it and returns to Start', () => {
    const s = showFiles(initialState())
    expect(s).toMatchObject({ open: true, filesOpen: true, active: 'files' })
    expect(closeFiles(s)).toMatchObject({ filesOpen: false, active: 'start' })
    const onFile = openFile(s, 'a.md')
    expect(closeFiles(onFile)).toMatchObject({ filesOpen: false, active: 'a.md' })
  })
  it('opens a terminal with an optional one-shot command', () => {
    const command = 'claude --resume 11111111-2222-3333-4444-555555555555'
    const s = openTerminal(initialState(), command)
    expect(s.open).toBe(true)
    expect(s.active).toBe('term:t1')
    expect(s.terminals).toEqual([{ key: 't1', title: 'Terminal 1', initialCommand: command }])
    expect(openTerminal(initialState()).terminals[0]?.initialCommand).toBeUndefined()
  })
  it('clamps width', () => {
    expect(setWidth(initialState(), 5000).width).toBe(900)
    expect(setWidth(initialState(), 10).width).toBe(320)
  })
})
