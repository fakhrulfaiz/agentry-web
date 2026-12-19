/** The office's light: the light theme follows the clock gently (never dim), the dark theme always has its evening look. */
import * as THREE from 'three'
import { DARK_PALETTE, LIGHT_PALETTE, type WorldPalette } from './layout'

export interface Daylight {
  /** 0.7 to 1 in light, in tenths so the baked reflections change in a few steps; a fixed 0.5 in dark. */
  level: number
  palette: WorldPalette
  /** Where the sun is, high at noon and low in the evening. */
  sun: [number, number, number]
  /** The page colour: background and fog. */
  fog: string
}

const SHADE = new THREE.Color('#aab3cc')
const EVENING_KEY = new THREE.Color('#ffd9b0')
const tone = (color: string, level: number) => new THREE.Color(color).lerp(SHADE, (1 - level) * 0.35).getStyle()

/** Sun height 0..1: up from 6 to 18 o'clock, highest at noon. */
export function sunHeight(hour: number): number {
  return Math.max(0, Math.sin(((hour - 6) / 12) * Math.PI))
}

export function daylightAt(hour: number, isDark: boolean): Daylight {
  if (isDark) return { level: 0.5, palette: DARK_PALETTE, sun: [14, 30, 16], fog: DARK_PALETTE.bg }
  const level = Math.round((0.7 + 0.3 * Math.min(1, sunHeight(hour) * 1.6)) * 10) / 10
  const day = LIGHT_PALETTE
  return {
    level,
    palette: {
      ...day,
      floor: tone(day.floor, level),
      wallNS: tone(day.wallNS, level),
      wallEW: tone(day.wallEW, level),
      directional: day.directional * (0.7 + 0.3 * level),
      keyColor: new THREE.Color(day.keyColor).lerp(EVENING_KEY, (1 - level) * 1.5).getStyle(),
    },
    sun: [14, 14 + 24 * sunHeight(hour), 16],
    fog: day.bg,
  }
}

/** The hour now, as a fraction; `?hour=22` in the address previews another time. */
export function currentHour(now = new Date(), search = typeof window === 'undefined' ? '' : window.location.search): number {
  const preview = Number(new URLSearchParams(search).get('hour'))
  return search.includes('hour=') && preview >= 0 && preview < 24 ? preview : now.getHours() + now.getMinutes() / 60
}
