'use client'

import { useEffect, useState } from 'react'
import type { KanbanCard } from '@/api/types'
import { paceCards, type Paced } from './pace'

const STEP_MS = 1_000

/** The cards as the Office plays them; with `isPaced` off, the board as it is. */
export function usePacedCards(cards: readonly KanbanCard[] | null, isPaced: boolean): readonly KanbanCard[] | null {
  const [paced, setPaced] = useState<Paced | null>(null)
  useEffect(() => {
    if (cards === null) return
    const step = () => setPaced((before) => paceCards(before, cards, Date.now()))
    step()
    const timer = setInterval(step, STEP_MS)
    return () => clearInterval(timer)
  }, [cards])
  if (!isPaced) return cards
  return cards === null ? null : (paced?.cards ?? null)
}
