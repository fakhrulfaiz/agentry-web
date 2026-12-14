// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readBox, TemplateContext, TemplateField } from '@/ui/shared/TemplateField'

afterEach(cleanup)

describe('TemplateField', () => {
  it('shows references as chips and reads back the very same text', () => {
    const value = 'Hi {{Order.customer.name}},\ntotal {{Order.total}}\n'
    render(
      <TemplateContext.Provider value={{ names: ['Order'], preview: () => null, focused: () => {} }}>
        <TemplateField label="Message" rows={4} value={value} onChange={vi.fn()} />
      </TemplateContext.Provider>,
    )
    const box = screen.getByRole('textbox', { name: 'Message' })
    expect(box.querySelectorAll('[data-ref]')).toHaveLength(2)
    expect(box.textContent).toContain('Order › customer › name')
    expect(box.textContent).not.toContain('{{')
    expect(readBox(box)).toBe(value)
  })
})
