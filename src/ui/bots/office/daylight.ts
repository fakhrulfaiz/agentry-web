/** The office's light through the day: the day palette dimmed and cooled toward night, by the local hour. */
import * as THREE from 'three'
import { DAY_PALETTE, type WorldPalette } from './layout'

export interface Daylight {
  /** 0 (night) to 1 (full day), in tenths so the baked reflections change in a few steps. */
  level: number
  palette: WorldPalette
  /** Where the sun is, high at noon and below the horizon at night. */
  sun: [number, number, number]
  fog: string
}

const NIGHT_KEY = new THREE.Color('#8fa8ff')
const NIGHT_FOG = new THREE.Color('#1c2438')
const DAY_FOG = new THREE.Color('#d6dde5')
const mix = (night: number, day: number, level: number) => night + (day - night) * level
const tone = (day: string, night: string, level: number) => new THREE.Color(day).lerp(new THREE.Color(night), 1 - level).getStyle()

/** Sun height 0..1: up from 6 to 18 o'clock, highest at noon. */
export function sunHeight(hour: number): number {
  return Math.max(0, Math.sin(((hour - 6) / 12) * Math.PI))
}

export function daylightAt(hour: number): Daylight {
  // Never fully dark: the office keeps its lights on.
  const level = Math.round((0.3 + 0.7 * Math.min(1, sunHeight(hour) * 1.6)) * 10) / 10
  const day = DAY_PALETTE
  return {
    level,
    palette: {
      floor: tone(day.floor, '#4a4f5e', level),
      rug: tone(day.rug, '#3a4660', level),
      wallNS: tone(day.wallNS, '#4c4f5c', level),
      wallEW: tone(day.wallEW, '#545766', level),
      hemiSky: tone(day.hemiSky, '#8fa8ff', level),
      hemiGround: tone(day.hemiGround, '#3a3f52', level),
      hemiIntensity: mix(0.3, day.hemiIntensity, level),
      ambient: mix(0.25, day.ambient, level),
      directional: mix(0.5, day.directional, level),
      envIntensity: mix(0.3, day.envIntensity, level),
      keyColor: new THREE.Color(day.keyColor).lerp(NIGHT_KEY, 1 - level).getStyle(),
    },
    sun: [14, 4 + 32 * sunHeight(hour), 16],
    fog: DAY_FOG.clone().lerp(NIGHT_FOG, 1 - level).getStyle(),
  }
}

/** The hour now, as a fraction; `?hour=22` in the address previews another time. */
export function currentHour(now = new Date(), search = typeof window === 'undefined' ? '' : window.location.search): number {
  const preview = Number(new URLSearchParams(search).get('hour'))
  return search.includes('hour=') && preview >= 0 && preview < 24 ? preview : now.getHours() + now.getMinutes() / 60
}
