/** Agentry mascot geometry, shared by the flat `BotAvatar` and the 3D office character. */
import type { BotMascotBody } from '@/api/types'

/** Each silhouette in a 40-unit box, and where its face sits (centre and scale). */
export const BODIES: Record<BotMascotBody, { d: string; face: [number, number, number] }> = {
  pointer: { d: 'M5 4 36 15.5 23.5 21.5 16.5 36Z', face: [17, 16.5, 0.74] },
  orb: { d: 'M3.5 20.5a16.5 16.5 0 1 0 33 0a16.5 16.5 0 1 0-33 0Z', face: [20, 20.5, 1] },
  tile: { d: 'M14 4.5h12a10 10 0 0 1 10 10v12a10 10 0 0 1-10 10h-12a10 10 0 0 1-10-10v-12a10 10 0 0 1 10-10Z', face: [20, 20.5, 1] },
  capsule: { d: 'M8.5 14.5a11.5 11.5 0 0 1 23 0v11.5a11.5 11.5 0 0 1-23 0Z', face: [20, 18.5, 0.88] },
  drop: { d: 'M20 3C16 10 7.5 17 7.5 24.5a12.5 12.5 0 0 0 25 0C32.5 17 24 10 20 3Z', face: [20, 24.5, 0.88] },
  prism: { d: 'M12.5 4h15l8.5 10.5-3 16-13 6-13.5-6.5-2.5-15.5Z', face: [20, 19.5, 0.95] },
  comet: { d: 'M21.5 3c2 8.5 6 12.5 15.5 16-9 2-13 6-16.5 18-2-9.5-6-14-16-17C14 17.5 18 12.5 21.5 3Z', face: [20.5, 20.5, 0.72] },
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
}
// Older names stored on bots before the faces were renamed.
FACES.focused = FACES.thoughtful!
FACES.sleepy = FACES.calm!
FACES.playful = FACES.wink!
