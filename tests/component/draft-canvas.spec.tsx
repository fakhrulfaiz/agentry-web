// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import '../helpers/dom'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const editors = vi.hoisted(() => ({
  docOnSave: null as null | ((html: string) => Promise<unknown>),
  sheetOnSave: null as null | ((json: string) => Promise<unknown>),
}))

vi.mock('@/ui/preview/DocEditor', () => ({
  DocEditor: (props: { onSave: (html: string) => Promise<unknown> }) => {
    editors.docOnSave = props.onSave
    return <div data-testid="doc-editor" />
  },
}))
vi.mock('@/ui/preview/SheetEditor', () => ({
  SheetEditor: (props: { onSave: (json: string) => Promise<unknown> }) => {
    editors.sheetOnSave = props.onSave
    return <div data-testid="sheet-editor" />
  },
}))

const { DraftCanvas } = await import('@/ui/chat/DraftCanvas')

afterEach(() => {
  editors.docOnSave = null
  editors.sheetOnSave = null
  cleanup()
})

describe('DraftCanvas', () => {
  it('draft edit does not promote chat', async () => {
    const onEdit = vi.fn(async () => ({ ok: true as const }))
    render(<DraftCanvas kind="doc" readRef={{ current: null }} />)

    expect(editors.docOnSave).not.toBeNull()
    const result = await editors.docOnSave!('<h1>Hello</h1>')

    expect(result).toEqual({ ok: true })
    expect(onEdit).not.toHaveBeenCalled()
  })
})
