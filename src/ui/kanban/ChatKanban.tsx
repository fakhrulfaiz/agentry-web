'use client'

/** Chat mode's Kanban: the shared board without the bots' cards, which are on Bot mode's board. */
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import { KanbanPage } from '@/ui/kanban/KanbanPage'
import { useFeature } from '@/ui/shell/features'

export function ChatKanban() {
  const botsOn = useFeature('bots')
  const [bots, setBots] = useState<ReadonlySet<string> | undefined>(undefined)
  // Without the list (or before it arrives) the board still works; bot cards then show too.
  useEffect(() => {
    if (!botsOn) return
    void api.listBots().then(page => setBots(new Set(page.data.map(b => b.id))), () => undefined)
  }, [botsOn])
  return <KanbanPage hiddenAssignees={bots} />
}
