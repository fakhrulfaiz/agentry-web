import { DESK_W } from '@/ui/bots/office/layout'
import { describe, expect, it } from 'vitest'
import { DESK_CAPACITY, DESK_CELL, DESK_COLUMNS, DESK_GRID_X, DESK_INSET, deskGroups, planDesks, type DeskGroup } from '@/ui/bots/office/desk-plan'

const group = (id: string, n: number): DeskGroup => ({ id, name: id, botIds: Array.from({ length: n }, (_, i) => `${id}${i}`) })
const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

describe('deskGroups', () => {
  const departments = [
    { id: 'd2', name: 'Support', position: 2 },
    { id: 'd1', name: 'Research', position: 1 },
    { id: 'd3', name: 'Empty', position: 3 },
  ]

  it('keeps department order, puts the open area last and omits empty departments', () => {
    const groups = deskGroups(
      [
        { id: 'a', departmentId: null },
        { id: 'b', departmentId: 'd2' },
        { id: 'c', departmentId: 'd1' },
      ],
      departments,
    )
    expect(groups.map((g) => [g.id, g.botIds])).toEqual([['d1', ['c']], ['d2', ['b']], ['', ['a']]])
    expect(groups.at(-1)!.name).toBe('Bots')
  })

  it('seats a bot of a deleted department in the open area', () => {
    const groups = deskGroups([{ id: 'a', departmentId: 'gone' }], departments)
    expect(groups).toEqual([{ id: '', name: 'Bots', botIds: ['a'] }])
  })
})

describe('planDesks', () => {
  it('lets a group of 3 and a group of 4 share a row with two rugs that do not overlap', () => {
    const { desks, areas } = planDesks([group('a', 3), group('b', 4)])
    expect(new Set(desks.map((d) => d.deskY)).size).toBe(1)
    expect(areas).toHaveLength(2)
    expect(overlap(areas[0]!, areas[1]!)).toBe(false)
  })

  it('puts the free columns between groups so a row with several groups spans the work area', () => {
    const { desks } = planDesks([group('a', 2), group('b', 2), group('c', 1)])
    const cols = desks.map((d) => Math.round((d.deskX - DESK_INSET - DESK_GRID_X) / DESK_CELL)).sort((x, y) => x - y)
    expect(cols[0]).toBe(0)
    expect(cols.at(-1)).toBe(DESK_COLUMNS - 1)
    expect(new Set(cols).size).toBe(5)
  })

  it('centres a row with one group', () => {
    const { desks } = planDesks([group('a', 3)])
    const cols = desks.map((d) => Math.round((d.deskX - DESK_INSET - DESK_GRID_X) / DESK_CELL))
    expect(cols).toEqual([2, 3, 4])
  })

  it('puts two groups of 5 on two rows', () => {
    const { desks } = planDesks([group('a', 5), group('b', 5)])
    expect(new Set(desks.map((d) => d.deskY)).size).toBe(2)
  })

  it('flows four groups of 5 over the rows, every bot seated once', () => {
    const groups = [group('a', 5), group('b', 5), group('c', 5), group('d', 5)]
    const { desks, areas } = planDesks(groups)
    expect(new Set(desks.map((d) => d.agentId)).size).toBe(20)
    expect(new Set(desks.map((d) => d.deskY)).size).toBe(3)
    // A group may continue on the next row: one rug per group per row.
    expect(areas.length).toBeGreaterThan(4)
  })

  it('seats at most DESK_CAPACITY bots and never overlaps two desks', () => {
    const { desks } = planDesks([group('a', 10), group('b', 20)])
    expect(desks).toHaveLength(DESK_CAPACITY)
    for (const [i, a] of desks.entries()) {
      for (const b of desks.slice(i + 1)) {
        expect(overlap({ x: a.deskX, y: a.deskY - 39, w: DESK_W, h: 40 }, { x: b.deskX, y: b.deskY - 39, w: DESK_W, h: 40 })).toBe(false)
      }
    }
  })
})
