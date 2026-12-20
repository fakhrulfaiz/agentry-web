import { describe, expect, it } from 'vitest'
import { panelKindOf } from '@/ui/shell/panels/panel-kind'

describe('panelKindOf', () => {
  it('gives each section its panel and boards and canvases the full width', () => {
    expect(panelKindOf('/artifacts')).toBe('artifacts')
    expect(panelKindOf('/agents/new')).toBe('agents')
    expect(panelKindOf('/sandboxes/env_1')).toBe('sandboxes')
    expect(panelKindOf('/plugins/skills/x')).toBe('plugins')
    expect(panelKindOf('/')).toBe('chats')
    expect(panelKindOf('/c/sesn_1')).toBe('chats')
    expect(panelKindOf('/bots')).toBe('chats')
    for (const path of ['/workflows', '/workflows/wf_1', '/kanban', '/scheduled', '/published', '/memory', '/bots/office', '/bots/kanban']) expect(panelKindOf(path)).toBeNull()
  })
})
