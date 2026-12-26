import { describe, expect, it } from 'vitest'
import { screenToolTitle } from '@/chat/screen-tools'
import { currentStepLabel } from '@/ui/chat/TurnGroup'

const code = 'const apps = await cua.findApps("Notepad"); inspect(apps);'

describe('screen steps in a chat', () => {
  it('reads as the call\'s description, never its code, for Agentry\'s own loop and an agent brain', () => {
    for (const name of ['cua_run_code', 'mcp__screen__cua_run_code']) {
      expect(screenToolTitle(name, JSON.stringify({ code, description: 'Open Notepad' }))).toBe('Open Notepad')
      expect(screenToolTitle(name, { code })).toBe('Using your screen')
    }
    expect(screenToolTitle('mcp__screen__cua_get_api_reference', {})).toBe('Reading how to use your screen')
    expect(screenToolTitle('mcp__screen__click', {})).toBe('Screen: click')
    expect(screenToolTitle('mcp__cua-driver-mcp__list_windows', {})).toBe('Screen: list windows')
    expect(screenToolTitle('bash', { command: 'ls' })).toBeNull()
  })

  it('names an Agentry tool an agent brain uses as Agentry itself does', () => {
    expect(currentStepLabel({ kind: 'tool', name: 'mcp__agentry__GMAIL_FETCH_EMAILS', args: { query: 'from:ana' }, status: 'running' } as never)).toBe('GMAIL_FETCH_EMAILS from:ana')
  })

  it('is what the running line says', () => {
    expect(currentStepLabel({ kind: 'tool', name: 'mcp__screen__cua_run_code', args: { code, description: 'Open Notepad' }, status: 'running' } as never)).toBe('Open Notepad')
  })
})
