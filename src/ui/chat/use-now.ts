'use client'

import { useEffect, useState } from 'react'

/** Epoch seconds, ticking once a second while `active`. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    if (!active) return
    setNow(Math.floor(Date.now() / 1000))
    const timer = setInterval(() => { setNow(Math.floor(Date.now() / 1000)) }, 1000)
    return () => { clearInterval(timer) }
  }, [active])
  return now
}
