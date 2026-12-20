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
    for (const path of ['/workflows', '/workflows/wf_1', '/kanban', '/scheduled', '/published', '/memory', '/bots/office', '/bots/kanban', '/bots/scheduled', '/bots/published', '/bots/memory']) expect(panelKindOf(path)).toBeNull()
  })
  it('gives Bot mode its own panel, and the same section panels under its own names', () => {
    for (const path of ['/bots', '/bots/bot_1', '/bots/chat/sesn_1']) expect(panelKindOf(path)).toBe('bots')
    expect(panelKindOf('/bots/apps')).toBe('plugins')
    expect(panelKindOf('/bots/apps/skills/x')).toBe('plugins')
    expect(panelKindOf('/bots/computers/env_1')).toBe('sandboxes')
    expect(panelKindOf('/bots/files')).toBe('artifacts')
  })
})
