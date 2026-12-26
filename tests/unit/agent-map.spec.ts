import { describe, expect, it } from 'vitest'
import type { OAIAgent, ToolGroupInfo } from '@/api/types'
import { emptyForm } from '@/agents/form'
import { describeAgent, type MapKnown, type MapOptions, type MapSettings } from '@/agents/map'
import { mapPicture } from '@/agents/map-picture'
import type { CodingTool } from '@/coding/tools'

const group = (name: string, tools: string[], mode: 'loaded' | 'off' = 'loaded'): ToolGroupInfo => ({ name, title: name.charAt(0).toUpperCase() + name.slice(1), description: '', tokens: 0, defaults: { agent: mode }, tools: tools.map((tool) => ({ name: tool, tokens: 0 })) })
const agent = (id: string, name: string, extra: object = {}) => ({ id, name, metadata: {}, ...extra }) as OAIAgent
const tool = (id: string, name: string, signed_in: boolean) => ({ id, name, signed_in }) as CodingTool
const known: MapKnown = {
  groups: [group('core', ['read', 'write', 'bash']), group('helpers', ['workflow', 'create_goal']), group('apps', ['apps_list']), group('learning', ['remember']), group('bots', ['bot_list'], 'off')],
  presets: [], tools: [{ name: 'read' }, { name: 'write' }, { name: 'bash' }, { name: 'glob' }], apps: ['gmail'],
  harnesses: [{ id: 'coding:claude-code', kind: 'coding', name: 'Claude Code', available: true, where: [] }, { id: 'dock/desk', kind: 'agent', name: 'Desk', available: true, where: [], framework: 'langgraph' }],
  agents: [agent('a1', 'Reviewer'), agent('a2', 'Writer'), agent('agentry', 'Agentry', { built_in: true })], hasMoreAgents: false,
  coding: { object: 'list', data: [tool('claude-code', 'Claude Code', true), tool('codex', 'Codex', false)], preferred: 'claude-code', secrets_enabled: true },
  skills: [{ name: 'docs', kind: 'builtin' }, { name: 'office', kind: 'bundled' }], library: [], own: [], servers: [],
}
const settings = (patch: Partial<MapSettings> = {}): MapSettings => ({ ...emptyForm('m1'), isDefaultBrain: false, ...patch, brain: patch.brain ?? null })
const options: MapOptions = { kind: 'agent', selfId: 'me', hasScreen: false, hasLearning: true }
const describe_ = (patch: Partial<MapSettings> = {}, more: Partial<MapOptions> = {}, facts: Partial<MapKnown> = {}) => describeAgent(settings(patch), { ...known, ...facts }, { ...options, ...more })
const ids = (map: ReturnType<typeof describe_>) => map.parts.map((part) => part.id)
const part = (map: ReturnType<typeof describe_>, id: string) => map.parts.find((one) => one.id === id)!
const titles = (map: ReturnType<typeof describe_>, id: string) => (part(map, id).lists ?? []).flatMap((list) => list.items.map((item) => item.title))

describe('describeAgent', () => {
  it('shows what is on, and leaves out what is off or empty', () => {
    const map = describe_()
    expect(ids(map)).toEqual(['skills', 'tools', 'apps', 'browser', 'subagents', 'agents'])
    expect(titles(map, 'tools')).toEqual(['Read', 'Write', 'Bash', 'Workflow', 'Create goal', 'Glob'])
    // Codex is not signed in, so it can be handed nothing.
    expect(titles(map, 'agents')).toEqual(['Reviewer', 'Writer', 'Claude Code', 'Agentry'])
    expect(map.gate?.note).toBe('Ask')
    expect(ids(describe_({ browser: 'off', subagents: false, toolGroups: { apps: 'off' }, skills: { builtin: [], library: [] } }, {}, { skills: [] }))).toEqual(['tools'])
    expect(ids(describe_({}, {}, { apps: null }))).not.toContain('apps')
    expect(ids(describe_({ toolGroups: { helpers: 'off' } }))).not.toContain('agents')
  })

  it('follows the tool list, and takes the coding tools away when coding is handed over', () => {
    expect(titles(describe_({ allTools: false, tools: ['read'] }), 'tools')).toEqual(['Read', 'Workflow', 'Create goal'])
    const map = describe_({ handOverCoding: true })
    expect(titles(map, 'tools')).toEqual(['Read', 'Create goal', 'Glob'])
    expect(ids(map)).not.toContain('subagents')
    expect(part(map, 'coding').note).toBe('Handed to Claude Code')
    expect(part(describe_({ handOverCoding: true, delegation: { mode: 'choose', agent_ids: ['codex'] } }), 'coding').isProblem).toBe(true)
  })

  it('says what no longer exists, but not when the names could not be read', () => {
    const patch = { delegation: { mode: 'choose' as const, agent_ids: ['a1', 'gone'] }, skills: { builtin: ['docs'], library: ['skill_x'] }, apps: { slack: 'all' as const } }
    const map = describe_(patch)
    expect(map.parts.filter((one) => one.id.startsWith('agent-')).map((one) => [one.title, one.isProblem ?? false])).toEqual([['Reviewer', false], ['Deleted agent', true], ['Agentry', false]])
    expect(part(map, 'skills').isProblem).toBe(true)
    expect(part(map, 'apps').isProblem).toBe(true)
    const unread = describe_(patch, {}, { agents: null, library: null, apps: null })
    expect(unread.parts.some((one) => one.isProblem)).toBe(false)
  })

  it('shows for each brain only what reaches it', () => {
    const everything = { learning: { enabled: true, memory: true, auto_approve: false }, screen: true, handOverCoding: true }
    const claude = describe_({ ...everything, brain: { tool: 'claude-code' } }, { hasScreen: true })
    expect(ids(claude)).toEqual(['own', 'browser', 'screen'])
    expect(claude.gate).not.toBeNull()
    expect(describe_({ brain: { tool: 'codex' } }).gate).toBeNull()
    expect(ids(describe_({ ...everything, brain: { tool: 'claude-code' } }, { given: { tools: true, apps: true, learning: true } }))).toEqual(['learning', 'own', 'tools', 'apps', 'browser'])
    const outside = describe_({ ...everything, brain: { runs_on: 'dock/desk' } }, { hasScreen: true })
    expect(outside).toMatchObject({ parts: [], gate: null, brain: { title: 'Desk', open: { kind: 'external', id: 'dock/desk' } } })
  })
})

describe('mapPicture', () => {
  it('keeps parts apart and on the sheet, wide and narrow, with the guarded ones inside the approvals', () => {
    const extra = ['one', 'two'].map((id) => ({ id, icon: 'clock', title: id, note: '', place: 'before' as const }))
    for (const map of [describe_({}, { extra }), describe_({ brain: { runs_on: 'dock/desk' } }), describe_({ brain: { tool: 'codex' } })]) {
      for (const isNarrow of [false, true]) {
        const picture = mapPicture(map, isNarrow)
        const box = picture.nodes.find((node) => node.isBox)
        const inside = new Set(box === undefined ? [] : map.parts.filter((one) => one.place === 'gated').map((one) => one.id))
        for (const node of picture.nodes) {
          expect(node.x >= 0 && node.y >= 0 && node.x + node.w <= picture.width && node.y + node.h <= picture.height, node.path).toBe(true)
          if (inside.has(node.path)) expect(node.y >= box!.y + 34 && node.y + node.h <= box!.y + box!.h && node.x > box!.x).toBe(true)
        }
        const flat = picture.nodes.filter((node) => !inside.has(node.path))
        flat.forEach((one, i) => flat.slice(i + 1).forEach((two) => expect(one.x + one.w <= two.x || two.x + two.w <= one.x || one.y + one.h <= two.y || two.y + two.h <= one.y, `${one.path} and ${two.path}`).toBe(true)))
      }
    }
  })
})
