import { describe, expect, it } from 'vitest'
import { editPage, type InsideCrew, type InsideGraph } from '@/agents/external'
import { crewPicture, graphPicture, type Picture } from '@/agents/picture'

const graph = (edges: [string, string, string?][], extra: Partial<Record<string, object>> = {}): InsideGraph => {
  const ids = [...new Set(edges.flatMap(([from, to]) => [from, to]))]
  return { nodes: ids.map((id) => ({ id, kind: id === 'S' ? 'start' : id === 'E' ? 'end' : 'function', ...extra[id] })), edges: edges.map(([from, to, label]) => ({ from, to, conditional: label !== undefined, label: label ?? '' })) }
}
const at = (picture: Picture, path: string) => picture.nodes.find((node) => node.path === path)!

/** Nodes at the same level never cover each other, and everything is on the sheet. */
function expectTidy(picture: Picture) {
  for (const node of picture.nodes) {
    expect(node.x).toBeGreaterThanOrEqual(0)
    expect(node.y).toBeGreaterThanOrEqual(0)
    expect(node.x + node.w).toBeLessThanOrEqual(picture.width)
    expect(node.y + node.h).toBeLessThanOrEqual(picture.height)
  }
  const flat = picture.nodes.filter((node) => !node.path.includes(':'))
  flat.forEach((one, i) => flat.slice(i + 1).forEach((two) => {
    expect(one.x + one.w <= two.x || two.x + two.w <= one.x || one.y + one.h <= two.y || two.y + two.h <= one.y, `${one.path} and ${two.path}`).toBe(true)
  }))
}

describe('graphPicture', () => {
  it('runs top to bottom through branches, and draws a loop as a line back up', () => {
    const picture = graphPicture(graph([['S', 'a'], ['a', 'b', 'yes'], ['a', 'c', 'no'], ['b', 'd'], ['c', 'd'], ['d', 'a', 'again'], ['d', 'E', 'good'], ['c', 'c']]))
    expectTidy(picture)
    expect(['S', 'a', 'b', 'd', 'E'].map((path) => at(picture, path).y)).toEqual([...['S', 'a', 'b', 'd', 'E'].map((path) => at(picture, path).y)].sort((x, y) => x - y))
    expect(at(picture, 'b').y).toBe(at(picture, 'c').y)
    expect(picture.lines.find((line) => line.from === 'd' && line.to === 'a')?.tip?.turn).toBe(180)
    expect(picture.nodes.map((node) => node.path)[0]).toBe('S')
    expect(at(picture, 'a').then).toBe('b (yes), c (no)')
  })

  it('puts a graph inside its node, with paths that tell them apart', () => {
    const inner = graph([['S', 'a'], ['a', 'E']])
    const picture = graphPicture(graph([['S', 'a'], ['a', 'sub'], ['sub', 'E']], { sub: { kind: 'graph', graph: inner } }))
    expectTidy(picture)
    const [box, child] = [at(picture, 'sub'), at(picture, 'sub:a')]
    expect(box.isBox).toBe(true)
    expect(child.x >= box.x && child.y >= box.y && child.x + child.w <= box.x + box.w && child.y + child.h <= box.y + box.h).toBe(true)
  })

  it('copes with names that are code, and with a very large tangled graph', () => {
    expectTidy(graphPicture(graph([['S', '__proto__'], ['__proto__', 'constructor'], ['constructor', 'E'], ['constructor', 'x'.repeat(300)]])))
    const edges = Array.from({ length: 1000 }, (_, i): [string, string] => [`n${String((i * 7) % 300)}`, `n${String((i * 13 + 5) % 300)}`])
    const start = performance.now()
    expect(graphPicture(graph(edges)).nodes).toHaveLength(300)
    expect(performance.now() - start).toBeLessThan(5000)
    expect(graphPicture({ nodes: [], edges: [] }).nodes).toEqual([])
  })
})

describe('crewPicture', () => {
  it('links members to their tasks and shows only the context the author chose', () => {
    const member = (role: string) => ({ role, goal: '', backstory: '', model: '', tools: [] })
    const task = (agent: number | null, context: number[], context_named: boolean) => ({ name: '', description: 'Do it\nwell', expected_output: '', agent, context, context_named, tools: [] })
    const crew: InsideCrew = { process: 'sequential', members: [member('Reader'), member('Writer'), member('Idle')], tasks: [task(0, [], false), task(1, [0], false), task(1, [0, 1], true), task(null, [0, 1, 2], false)] }
    const picture = crewPicture(crew)
    expectTidy(picture)
    expect(picture.lines.filter((line) => line.kind === 'link').map((line) => [line.from, line.to])).toEqual([['member-0', 'task-0'], ['member-1', 'task-1'], ['member-1', 'task-2']])
    expect(picture.lines.filter((line) => line.kind === 'context').map((line) => [line.from, line.to])).toEqual([['task-0', 'task-2']])
    expect(at(picture, 'task-0').title).toBe('1. Do it')
    expectTidy(crewPicture({ process: '', members: [member('Alone')], tasks: [] }))
  })
})

describe('editPage', () => {
  it('offers a page on the agents\' own computer only to a browser there, and only http addresses', () => {
    const local = { url: 'http://127.0.0.1:8790/#/a/x', local: true }
    expect(editPage(local, 'localhost')).toBe(local.url)
    expect(editPage(local, 'agentry.example.com')).toBeUndefined()
    expect(editPage(local, '127.0.0.1.example.com')).toBeUndefined()
    expect(editPage({ url: 'https://dock.example.com/', local: false }, 'agentry.example.com')).toBe('https://dock.example.com/')
    expect(editPage({ url: 'javascript:alert(1)', local: false }, 'localhost')).toBeUndefined()
  })
})
