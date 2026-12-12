'use client'

/** Chat mode's Kanban: the shared board without the bots' cards, which are on Bot mode's board. */
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import { KanbanPage } from '@/ui/kanban/KanbanPage'

export function ChatKanban() {
  const [bots, setBots] = useState<ReadonlySet<string> | undefined>(undefined)
  // Without the list (or before it arrives) the board still works; bot cards then show too.
  useEffect(() => {
    void api.listBots().then(page => setBots(new Set(page.data.map(b => b.id))), () => undefined)
  }, [])
  return <KanbanPage hiddenAssignees={bots} />
}
