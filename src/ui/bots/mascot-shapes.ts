/** Agentry mascot geometry, shared by the flat `BotAvatar` and the 3D office character. */
import type { BotMascotBody } from '@/api/types'

/** Each silhouette in a 40-unit box, and where its face sits (centre and scale). One closed outline each: the office puffs it into 3D. */
export const BODIES: Record<BotMascotBody, { d: string; face: [number, number, number] }> = {
  pointer: { d: 'M5 4 36 15.5 23.5 21.5 16.5 36Z', face: [17, 16.5, 0.74] },
  orb: { d: 'M3.5 20.5a16.5 16.5 0 1 0 33 0a16.5 16.5 0 1 0-33 0Z', face: [20, 20.5, 1] },
  tile: { d: 'M14 4.5h12a10 10 0 0 1 10 10v12a10 10 0 0 1-10 10h-12a10 10 0 0 1-10-10v-12a10 10 0 0 1 10-10Z', face: [20, 20.5, 1] },
  capsule: { d: 'M8.5 14.5a11.5 11.5 0 0 1 23 0v11.5a11.5 11.5 0 0 1-23 0Z', face: [20, 18.5, 0.88] },
  drop: { d: 'M20 3C16 10 7.5 17 7.5 24.5a12.5 12.5 0 0 0 25 0C32.5 17 24 10 20 3Z', face: [20, 24.5, 0.88] },
  prism: { d: 'M12.5 4h15l8.5 10.5-3 16-13 6-13.5-6.5-2.5-15.5Z', face: [20, 19.5, 0.95] },
  comet: { d: 'M21.5 3c2 8.5 6 12.5 15.5 16-9 2-13 6-16.5 18-2-9.5-6-14-16-17C14 17.5 18 12.5 21.5 3Z', face: [20.5, 20.5, 0.72] },
  ghost: { d: 'M7 18.5a13 13 0 0 1 26 0v17l-4.4-3.4-4.3 3.4-4.3-3.4-4.3 3.4-4.3-3.4L7 35.5Z', face: [20, 18.5, 0.95] },
  cat: { d: 'M6 5l8 5.4a18 18 0 0 1 12 0L34 5v17.5c0 7.5-6 13-14 13s-14-5.5-14-13Z', face: [20, 22.5, 0.95] },
  bunny: { d: 'M13 3.5c3 0 4.3 5 4.6 10.9a15 15 0 0 1 4.8 0C22.7 8.5 24 3.5 27 3.5s4 6.7 2.2 13.1A11.5 11.5 0 0 1 32 24.5C32 31.5 27 36.5 20 36.5S8 31.5 8 24.5a11.5 11.5 0 0 1 2.8-7.9C9 10.2 10 3.5 13 3.5Z', face: [20, 25, 0.84] },
  bear: { d: 'M14.7 8.1a17 17 0 0 1 10.6 0A5.5 5.5 0 1 1 33 14.3 14 14 0 0 1 34.5 21C34.5 30 28 36 20 36S5.5 30 5.5 21A14 14 0 0 1 7 14.3 5.5 5.5 0 1 1 14.7 8.1Z', face: [20, 22, 0.95] },
  cloud: { d: 'M11 33a8 8 0 0 1-1.5-15.8A11 11 0 0 1 30.4 15 9.2 9.2 0 0 1 29.5 33Z', face: [20, 23, 0.9] },
  star: { d: 'M20 3.5l5 10.3 11.3 1.6-8.2 8 2 11.3L20 29.3 9.9 34.7l2-11.3-8.2-8L15 13.8Z', face: [20, 20.5, 0.74] },
  flower: { d: 'M20.0 7.0A7.3 7.3 0 0 1 31.3 13.5A7.3 7.3 0 0 1 31.3 26.5A7.3 7.3 0 0 1 20.0 33.0A7.3 7.3 0 0 1 8.7 26.5A7.3 7.3 0 0 1 8.7 13.5A7.3 7.3 0 0 1 20.0 7.0Z', face: [20, 20.5, 0.9] },
  cookie: { d: 'M20.0 5.4A4.7 4.7 0 0 1 28.6 8.2A4.7 4.7 0 0 1 33.9 15.5A4.7 4.7 0 0 1 33.9 24.5A4.7 4.7 0 0 1 28.6 31.8A4.7 4.7 0 0 1 20.0 34.6A4.7 4.7 0 0 1 11.4 31.8A4.7 4.7 0 0 1 6.1 24.5A4.7 4.7 0 0 1 6.1 15.5A4.7 4.7 0 0 1 11.4 8.2A4.7 4.7 0 0 1 20.0 5.4Z', face: [20, 20.5, 1] },
  heart: { d: 'M20 35.5C10 28.5 4 22.5 4 15a8.6 8.6 0 0 1 16-4.4A8.6 8.6 0 0 1 36 15c0 7.5-6 13.5-16 20.5Z', face: [20, 18.5, 0.86] },
  droid: { d: 'M18.6 10V7.6a2.8 2.8 0 1 1 2.8 0V10H28a7 7 0 0 1 7 7v11a7 7 0 0 1-7 7H12a7 7 0 0 1-7-7V17a7 7 0 0 1 7-7Z', face: [20, 22.5, 0.92] },
  egg: { d: 'M20 3.5c7 0 12.5 9.5 12.5 18.5S27 36.5 20 36.5 7.5 31 7.5 22 13 3.5 20 3.5Z', face: [20, 22, 0.92] },
  hexagon: { d: 'M20 3.5L34.5 11.8v16.4L20 36.5 5.5 28.2V11.8Z', face: [20, 20.5, 0.95] },
  sprout: { d: 'M19 10.5C18.6 8.6 17.4 7.4 15 7.2 12 7 10.6 5.4 10 3.4c4.6-.6 8.4.6 10 4 1.6-3.4 5.4-4.6 10-4-.6 2-2 3.6-5 3.8-2.4.2-3.6 1.4-4 3.3A13 13 0 1 1 19 10.5Z', face: [20, 24, 0.9] },
  mushroom: { d: 'M20 4C29.5 4 36.5 10.5 36.5 17c0 2.6-2.2 3.8-5 3.8H29L30.4 31c.5 3.4-1.7 5.5-4.7 5.5H14.3C11.3 36.5 9.1 34.4 9.6 31L11 20.8H8.5C5.7 20.8 3.5 19.6 3.5 17 3.5 10.5 10.5 4 20 4Z', face: [20, 26.5, 0.74] },
  gem: { d: 'M11 5h18l7.5 10L20 36.5 3.5 15Z', face: [20, 16.5, 0.8] },
  pebble: { d: 'M3.5 24C3.5 15.5 11 10 21 10s15.5 5.5 15.5 13.5S30 33.5 20 33.5 3.5 31.5 3.5 24Z', face: [20, 22.5, 0.92] },
}

export type Eye = { kind: 'open'; x: number; y: number; rx: number; ry: number } | { kind: 'shut'; d: string }
export type Mark = { d: string; filled?: boolean }

const open = (x: number, y: number, rx: number, ry: number): Eye => ({ kind: 'open', x, y, rx, ry })
const shut = (d: string): Eye => ({ kind: 'shut', d })

/** Faces in units around their own centre (about 16 wide): eyes, then mouth and any brow. */
export const FACES: Record<string, { eyes: Eye[]; marks: Mark[] }> = {
  friendly: { eyes: [open(-4.3, -1.6, 2.8, 3.6), open(4.3, -1.6, 2.8, 3.6)], marks: [{ d: 'M-3 3.6q3 2.8 6 0' }] },
  calm: { eyes: [shut('M-6.6-1.2q2.3-2.6 4.6 0'), shut('M2-1.2q2.3-2.6 4.6 0')], marks: [{ d: 'M-2.2 4q2.2 1.8 4.4 0' }] },
  curious: {
    eyes: [open(-4.3, -1.2, 2.6, 3.2), open(4.5, -2, 3.2, 4.1)],
    marks: [{ d: 'M1.8-7.2q2.7-1.7 5.4 0' }, { d: 'M-1.6 4.4q1.6-1.1 3.2 0' }],
  },
  wink: { eyes: [open(-4.3, -1.6, 2.8, 3.6), shut('M2-1.2q2.3 2 4.6 0')], marks: [{ d: 'M-3.4 3.2q3.4 3.6 6.8 0' }] },
  thoughtful: { eyes: [open(-3.6, -2.4, 2.5, 3.1), open(4.9, -2.4, 2.5, 3.1)], marks: [{ d: 'M-0.6 4.4h3.4' }] },
  surprised: {
    eyes: [open(-4.4, -1.8, 3.4, 3.8), open(4.4, -1.8, 3.4, 3.8)],
    marks: [{ d: 'M-1.5 4.6a1.5 1.9 0 1 0 3 0a1.5 1.9 0 1 0-3 0Z', filled: true }],
  },
  happy: { eyes: [shut('M-6.8-0.4q2.5-4 5 0'), shut('M1.8-0.4q2.5-4 5 0')], marks: [{ d: 'M-3.6 2.4h7.2a3.6 3.8 0 0 1-7.2 0Z', filled: true }] },
  laughing: { eyes: [shut('M-6.6-3.8l4.2 2.3-4.2 2.3'), shut('M6.6-3.8l-4.2 2.3 4.2 2.3')], marks: [{ d: 'M-3.8 2.8h7.6a3.8 4.2 0 0 1-7.6 0Z', filled: true }] },
  cool: {
    eyes: [],
    marks: [{ d: 'M-8.4-4.4H-0.8v2.6a3.8 3.4 0 0 1-7.6 0Z', filled: true }, { d: 'M0.8-4.4h7.6v2.6a3.8 3.4 0 0 1-7.6 0Z', filled: true }, { d: 'M-8-4H8' }, { d: 'M-1.8 4.6q2.6 0.8 4.4-1.2' }],
  },
  cheeky: { eyes: [open(-4.3, -1.8, 2.7, 3.4), open(4.3, -1.8, 2.7, 3.4)], marks: [{ d: 'M-3.4 3.2h6.8' }, { d: 'M-0.6 3.2h3.4v2a1.7 1.7 0 0 1-3.4 0Z', filled: true }] },
  smirk: { eyes: [shut('M-6.8-1.8h4.8'), shut('M2-1.8h4.8')], marks: [{ d: 'M-2.4 4.2q3 0.6 5-2' }] },
  shy: { eyes: [open(-3.8, -0.6, 2, 2.6), open(3.8, -0.6, 2, 2.6)], marks: [{ d: 'M-1.4 4q1.4 1.1 2.8 0' }, { d: 'M-8.4 3h1.6' }, { d: 'M6.8 3h1.6' }] },
  determined: { eyes: [open(-4.2, -0.8, 2.6, 2.9), open(4.2, -0.8, 2.6, 2.9)], marks: [{ d: 'M-7.4-6.8l4.6 1.8' }, { d: 'M7.4-6.8l-4.6 1.8' }, { d: 'M-2.4 4.4h4.8' }] },
  grumpy: { eyes: [open(-4.2, -0.6, 2.3, 2.2), open(4.2, -0.6, 2.3, 2.2)], marks: [{ d: 'M-7.2-5.6l5 2' }, { d: 'M7.2-5.6l-5 2' }, { d: 'M-2.8 5.4q2.8-2.6 5.6 0' }] },
  dreamy: { eyes: [shut('M-6.8-2.4q2.5 3 5 0'), shut('M1.8-2.4q2.5 3 5 0')], marks: [{ d: 'M-2.6 3.6q2.6 2.4 5.2 0' }] },
  starry: { eyes: [], marks: [{ d: 'M-4.6-6.4q.7 3.5 4 4.2q-3.3.7-4 4.2q-.7-3.5-4-4.2q3.3-.7 4-4.2Z', filled: true }, { d: 'M4.6-6.4q.7 3.5 4 4.2q-3.3.7-4 4.2q-.7-3.5-4-4.2q3.3-.7 4-4.2Z', filled: true }, { d: 'M-3 4.2q3 2.8 6 0' }] },
  smitten: { eyes: [], marks: [{ d: 'M-4.8 1.2c-3-2-4-3.4-4-5a2.1 2.1 0 0 1 4-1 2.1 2.1 0 0 1 4 1c0 1.6-1 3-4 5Z', filled: true }, { d: 'M4.8 1.2c-3-2-4-3.4-4-5a2.1 2.1 0 0 1 4-1 2.1 2.1 0 0 1 4 1c0 1.6-1 3-4 5Z', filled: true }, { d: 'M-3 4.2q3 2.8 6 0' }] },
  pixel: { eyes: [shut('M-4.4-4v4.6'), shut('M4.4-4v4.6')], marks: [{ d: 'M-3.6 3.6v1.4h7.2v-1.4' }] },
  cyclops: { eyes: [open(0, -2, 4.4, 4.6)], marks: [{ d: 'M-2.6 5q2.6 1.8 5.2 0' }] },
}
/** The face of a bot that is paused, whatever its own. */
export const ASLEEP: { eyes: Eye[]; marks: Mark[] } = { eyes: FACES.dreamy!.eyes, marks: [{ d: 'M-1.4 4a1.4 1.5 0 1 0 2.8 0a1.4 1.5 0 1 0-2.8 0Z', filled: true }] }
// Older names stored on bots before the faces were renamed.
FACES.focused = FACES.thoughtful!
FACES.sleepy = FACES.calm!
FACES.playful = FACES.wink!
