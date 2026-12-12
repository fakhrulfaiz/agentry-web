'use client'

/** Today's cost for the spend sign, reread every minute while the tab is visible; null when unknown. */
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import { rangeDates } from '@/usage/format'

export function useOfficeSpend(): number | null {
  const [cost, setCost] = useState<number | null>(null)
  useEffect(() => {
    let alive = true
    const load = () => {
      if (document.visibilityState !== 'visible') return
      api.getUsage({ ...rangeDates('today'), group: 'day' }).then((report) => alive && setCost(report.total.cost_usd), () => undefined)
    }
    load()
    const timer = setInterval(load, 60_000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [])
  return cost
}
