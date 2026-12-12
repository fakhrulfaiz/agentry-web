'use client'

import { useEffect, useRef } from 'react'

/**
 * The office's own sound, made in the browser (no files): a low room hum, and
 * keyboard clicks that come more often the more bots are working. Off until you turn it on.
 */
export function useOfficeSound(isOn: boolean, working: number) {
  const workingRef = useRef(working)
  workingRef.current = working
  useEffect(() => {
    if (!isOn || typeof window === 'undefined' || typeof window.AudioContext !== 'function') return
    const ctx = new AudioContext()
    const master = ctx.createGain()
    master.gain.value = 0.5
    master.connect(ctx.destination)

    // Room hum: looped noise through a low-pass filter.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = noise.getChannelData(0)
    let last = 0
    for (let i = 0; i < data.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02
      data[i] = last * 3.5
    }
    const hum = ctx.createBufferSource()
    hum.buffer = noise
    hum.loop = true
    const low = ctx.createBiquadFilter()
    low.type = 'lowpass'
    low.frequency.value = 260
    const humGain = ctx.createGain()
    humGain.gain.value = 0.18
    hum.connect(low).connect(humGain).connect(master)
    hum.start()

    const click = () => {
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'square'
      osc.frequency.value = 1800 + Math.random() * 1400
      gain.gain.setValueAtTime(0.025, now)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03)
      osc.connect(gain).connect(master)
      osc.start(now)
      osc.stop(now + 0.04)
    }
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      if (workingRef.current > 0) click()
      timer = setTimeout(tick, 90 + Math.random() * 500 / Math.min(8, Math.max(1, workingRef.current)))
    }
    tick()
    void ctx.resume()
    return () => {
      clearTimeout(timer)
      void ctx.close()
    }
  }, [isOn])
}
