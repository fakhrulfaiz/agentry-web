'use client'

import { useCallback, useEffect, useState } from 'react'
import type { KanbanCard } from '@/api/types'
import { arriveCard, paceCards, type Paced } from './pace'

const STEP_MS = 1_000

/** The cards as the Office's wall shows them (`isPaced` off: the board as it is), and the bots' arrivals. */
export function usePacedCards(cards: readonly KanbanCard[] | null, isPaced: boolean) {
  const [paced, setPaced] = useState<Paced | null>(null)
  useEffect(() => {
    if (cards === null) return
    const step = () => setPaced((before) => paceCards(before, cards, Date.now()))
    step()
    const timer = setInterval(step, STEP_MS)
    return () => clearInterval(timer)
  }, [cards])
  const arrive = useCallback((cardId: string, kind: 'take' | 'drop') => {
    setPaced((before) => before && arriveCard(before, cardId, kind))
  }, [])
  const shown = !isPaced ? cards : cards === null ? null : (paced?.cards ?? null)
  return [shown, arrive] as const
}
