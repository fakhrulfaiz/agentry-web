/**
 * Bot mode's grouping, shared by the sidebar and the Bots page: the crowned Agentry first, then the
 * **Bots** section (no department), then one section per department. Departments are folders, not walls.
 */
import { useCallback, useState } from 'react'
import type { Bot, BotDepartment } from '@/api/types'

export interface BotSection {
  /** `bots` for the no-department section, else the department id. */
  id: string
  label: string
  department: BotDepartment | null
  bots: Bot[]
}

export interface BotSections {
  crown: Bot | null
  sections: BotSection[]
}

export function groupBots(bots: readonly Bot[], departments: readonly BotDepartment[]): BotSections {
  const known = new Set(departments.map((row) => row.id))
  const crown = bots.find((bot) => bot.crowned === true) ?? null
  const rest = bots.filter((bot) => bot.crowned !== true)
  // A bot filed in a department that no longer exists still shows, under Bots.
  const loose = rest.filter((bot) => bot.department_id == null || !known.has(bot.department_id))
  const sections: BotSection[] = []
  if (loose.length > 0) sections.push({ id: 'bots', label: 'Bots', department: null, bots: loose })
  for (const department of [...departments].sort((a, b) => a.position - b.position)) {
    sections.push({ id: department.id, label: department.name, department, bots: rest.filter((bot) => bot.department_id === department.id) })
  }
  return { crown, sections }
}

const KEY = 'agentry_bot_folded:'

/** Whether a section is folded, remembered per browser (best effort). */
export function useFolded(sectionId: string): [boolean, (next: boolean) => void] {
  const [folded, setFolded] = useState(() => {
    try { return window.localStorage.getItem(KEY + sectionId) === '1' } catch { return false }
  })
  const set = useCallback((next: boolean) => {
    setFolded(next)
    try { window.localStorage.setItem(KEY + sectionId, next ? '1' : '0') } catch { /* storage is optional */ }
  }, [sectionId])
  return [folded, set]
}
