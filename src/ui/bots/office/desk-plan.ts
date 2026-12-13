/** Which desks a department gets: groups of bots laid out on a grid of rugs (canvas space). */

export interface DeskGroup {
  id: string
  name: string
  botIds: string[]
}

export interface DeskArea {
  groupId: string
  name: string
  x: number
  y: number
  w: number
  h: number
}

/** Desks the room holds besides Agentry's. A bot past this has no desk and works from the lounge. */
export const DESK_CAPACITY = 21
export const DESK_COLUMNS = 7
export const DESK_CELL = 165
export const DESK_GRID_X = 225
// Rows are far enough apart that a tag over one row's bots stays clear of the plate of the row behind.
const ROW_Y: Record<number, readonly number[]> = { 1: [820], 2: [660, 940], 3: [560, 800, 1040] }
const AREA_INSET = 8
/** A desk is 125 wide in a 165 cell, centred. */
export const DESK_INSET = 20

/** Departments in their own order, then the open area (id '') for bots with none or with a deleted one. */
export function deskGroups(
  bots: readonly { id: string; departmentId: string | null }[],
  departments: readonly { id: string; name: string; position: number }[],
): DeskGroup[] {
  const known = new Set(departments.map((d) => d.id))
  const ordered = departments.map((d, i) => ({ d, i })).sort((a, b) => a.d.position - b.d.position || a.i - b.i)
  const groups: DeskGroup[] = ordered.map(({ d }) => ({
    id: d.id,
    name: d.name,
    botIds: bots.filter((b) => b.departmentId === d.id).map((b) => b.id),
  }))
  groups.push({ id: '', name: 'Bots', botIds: bots.filter((b) => b.departmentId === null || !known.has(b.departmentId)).map((b) => b.id) })
  return groups.filter((g) => g.botIds.length > 0)
}

/** The groups without one bot (the one with the executive desk). */
export function withoutBot(groups: readonly DeskGroup[], botId: string | null | undefined): DeskGroup[] {
  return groups.map((g) => ({ ...g, botIds: g.botIds.filter((id) => id !== botId) })).filter((g) => g.botIds.length > 0)
}

type Segment = { group: DeskGroup; ids: string[] }

/** Whole groups first-fit onto rows of seven; when one does not fit, everyone flows in reading order. */
function rowsFor(groups: readonly DeskGroup[]): Segment[][] {
  const used: number[] = []
  const rows: Segment[][] = []
  let fits = true
  for (const group of groups) {
    const size = group.botIds.length
    let at = used.findIndex((u) => u + size <= DESK_COLUMNS)
    if (at < 0) {
      if (size > DESK_COLUMNS || rows.length >= 3) {
        fits = false
        break
      }
      at = rows.length
      rows.push([])
      used.push(0)
    }
    rows[at]!.push({ group, ids: group.botIds })
    used[at]! += size
  }
  if (fits) return rows
  const flow: { group: DeskGroup; id: string }[] = groups.flatMap((group) => group.botIds.map((id) => ({ group, id })))
  const flowed: Segment[][] = []
  for (let i = 0; i < flow.length; i += DESK_COLUMNS) {
    const row: Segment[] = []
    for (const item of flow.slice(i, i + DESK_COLUMNS)) {
      const last = row[row.length - 1]
      if (last && last.group === item.group) last.ids.push(item.id)
      else row.push({ group: item.group, ids: [item.id] })
    }
    flowed.push(row)
  }
  return flowed
}

export function planDesks(groups: readonly DeskGroup[]): {
  desks: { agentId: string; deskX: number; deskY: number }[]
  areas: DeskArea[]
} {
  let left = DESK_CAPACITY
  const capped: DeskGroup[] = []
  for (const group of groups) {
    if (left <= 0) break
    const botIds = group.botIds.slice(0, left)
    left -= botIds.length
    if (botIds.length > 0) capped.push({ ...group, botIds })
  }
  const rows = rowsFor(capped)
  const desks: { agentId: string; deskX: number; deskY: number }[] = []
  const areas: DeskArea[] = []
  rows.forEach((row, r) => {
    const deskY = ROW_Y[rows.length]![r]!
    const total = row.reduce((sum, seg) => sum + seg.ids.length, 0)
    // Rows start on a whole column, so every row shares the same aisles. Free columns become the gaps between
    // groups so the row spans the work area; a lone group is centred.
    const free = DESK_COLUMNS - total
    const slots = row.length - 1
    let col = slots === 0 ? Math.floor(free / 2) : 0
    let index = 0
    for (const seg of row) {
      const cellLeft = DESK_GRID_X + col * DESK_CELL
      areas.push({
        groupId: seg.group.id,
        name: seg.group.name,
        x: cellLeft + AREA_INSET,
        y: deskY - 100,
        w: seg.ids.length * DESK_CELL - AREA_INSET * 2,
        h: 170,
      })
      for (const agentId of seg.ids) {
        desks.push({ agentId, deskX: DESK_GRID_X + col * DESK_CELL + DESK_INSET, deskY })
        col++
      }
      if (slots > 0 && index < slots) col += Math.floor(free / slots) + (index < free % slots ? 1 : 0)
      index++
    }
  })
  return { desks, areas }
}
