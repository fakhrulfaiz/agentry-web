'use client'

/** A picture of a window from the desktop app (`desktop/capture.mjs`) goes to the message box on the page, or to that of a new chat. */
import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'

const takers: Array<(file: File) => void> = []
let waiting: File | null = null

/** @returns whether a message box took it. */
export function handCapture(file: File): boolean {
  const taker = takers.at(-1)
  if (taker === undefined) waiting = file
  else taker(file)
  return taker !== undefined
}

/** For a message box that takes files: the one that appeared last gets the picture. */
export function useCaptured(canTake: boolean, take: (files: File[]) => void): void {
  const latest = useRef(take)
  useEffect(() => { latest.current = take })
  useEffect(() => {
    if (!canTake) return
    const taker = (file: File) => latest.current([file])
    takers.push(taker)
    if (waiting !== null) {
      taker(waiting)
      waiting = null
    }
    return () => { takers.splice(takers.indexOf(taker), 1) }
  }, [canTake])
}

export function CaptureReceiver(): null {
  const router = useRouter()
  useEffect(() => {
    const onCapture = (event: Event) => {
      const { name, data } = (event as CustomEvent<{ name?: unknown; data?: unknown }>).detail ?? {}
      if (typeof name !== 'string' || typeof data !== 'string') return
      event.preventDefault()
      const file = new File([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))], name, { type: 'image/png' })
      if (!handCapture(file)) router.push('/')
    }
    window.addEventListener('agentry-capture', onCapture)
    return () => window.removeEventListener('agentry-capture', onCapture)
  }, [router])
  return null
}
