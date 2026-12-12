/** Pictures the office hangs on its walls, drawn on canvases: bot portraits, the team board and a clock. */
import * as THREE from 'three'
import { HUES } from '@/ui/brand/palette'
import { BODIES, FACES } from '../mascot-shapes'
import type { MascotLook } from './MascotRig'

const FONT = 'Inter, Arial, sans-serif'

export function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

/** A framed portrait of a bot: its own mascot and name. 256 × 320. */
export function drawPortrait(ctx: CanvasRenderingContext2D, name: string, look: MascotLook) {
  const { d, face: [fx, fy, fs] } = BODIES[look.body] ?? BODIES.orb
  const { eyes, marks } = FACES[look.face] ?? FACES.friendly!
  const hue = HUES[look.color]
  ctx.fillStyle = '#fbfaf7'
  ctx.fillRect(0, 0, 256, 320)
  ctx.save()
  ctx.translate(28, 28)
  ctx.scale(5, 5)
  ctx.fillStyle = ctx.strokeStyle = hue
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  const body = new Path2D(d)
  ctx.fill(body)
  ctx.stroke(body)
  ctx.translate(fx, fy)
  ctx.scale(fs * 1.22, fs * 1.22)
  ctx.fillStyle = ctx.strokeStyle = '#ffffff'
  ctx.lineCap = 'round'
  for (const eye of eyes) {
    if (eye.kind === 'open') {
      ctx.beginPath()
      ctx.ellipse(eye.x, eye.y, eye.rx, eye.ry, 0, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.lineWidth = 1.9
      ctx.stroke(new Path2D(eye.d))
    }
  }
  ctx.lineWidth = 1.7
  for (const mark of marks) {
    if (mark.filled) ctx.fill(new Path2D(mark.d))
    else ctx.stroke(new Path2D(mark.d))
  }
  ctx.restore()
  ctx.fillStyle = '#2b303b'
  ctx.font = `600 30px ${FONT}`
  ctx.textAlign = 'center'
  ctx.fillText(name, 128, 282, 232)
}

export interface TeamCounts {
  working: number
  waiting: number
  resting: number
}

/** The live team board. 640 × 400. */
export function drawBoard(ctx: CanvasRenderingContext2D, counts: TeamCounts) {
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 640, 400)
  ctx.fillStyle = '#19398d'
  ctx.font = `700 44px ${FONT}`
  ctx.textAlign = 'left'
  ctx.fillText('Team now', 40, 72)
  const rows: Array<[string, number, string]> = [
    ['Working', counts.working, '#4f8cff'],
    ['Needs you', counts.waiting, '#ff9f0a'],
    ['Resting', counts.resting, '#8a93a3'],
  ]
  rows.forEach(([label, count, color], i) => {
    const y = 150 + i * 90
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(56, y - 14, 14, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#2b303b'
    ctx.font = `500 42px ${FONT}`
    ctx.textAlign = 'left'
    ctx.fillText(label, 96, y)
    ctx.font = `700 60px ${FONT}`
    ctx.textAlign = 'right'
    ctx.fillText(String(count), 600, y + 4)
  })
}

/** A wall clock showing `time`. 256 × 256, transparent outside the dial. */
export function drawClock(ctx: CanvasRenderingContext2D, time: Date) {
  ctx.translate(128, 128)
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#2b303b'
  ctx.lineWidth = 12
  ctx.beginPath()
  ctx.arc(0, 0, 118, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.lineCap = 'round'
  const hand = (turn: number, length: number, width: number) => {
    const angle = turn * Math.PI * 2 - Math.PI / 2
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(Math.cos(angle) * length, Math.sin(angle) * length)
    ctx.stroke()
  }
  for (let i = 0; i < 12; i++) {
    ctx.save()
    ctx.rotate((i / 12) * Math.PI * 2)
    ctx.fillStyle = '#2b303b'
    ctx.fillRect(-3, -104, 6, 14)
    ctx.restore()
  }
  hand((time.getHours() % 12) / 12 + time.getMinutes() / 720, 60, 12)
  hand(time.getMinutes() / 60, 90, 8)
}

/** A computer's screen when there is no live picture: what it is, and a light for its state. 320 × 200. */
export function drawComputer(ctx: CanvasRenderingContext2D, title: string, detail: string, light: string) {
  ctx.fillStyle = '#1b2130'
  ctx.fillRect(0, 0, 320, 200)
  ctx.fillStyle = light
  ctx.beginPath()
  ctx.arc(30, 34, 11, 0, Math.PI * 2)
  ctx.fill()
  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 34px ${FONT}`
  ctx.fillText(title, 160, 104, 300)
  ctx.fillStyle = '#aab4c8'
  ctx.font = `400 22px ${FONT}`
  ctx.fillText(detail, 160, 150, 300)
}

/** A published site on its stand: name and where it lives. 384 × 256. */
export function drawSite(ctx: CanvasRenderingContext2D, name: string, host: string, isNew: boolean) {
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 384, 256)
  ctx.fillStyle = '#19398d'
  ctx.fillRect(0, 0, 384, 52)
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 26px ${FONT}`
  ctx.textAlign = 'left'
  ctx.fillText(isNew ? 'Just published' : 'Published', 20, 36)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#2b303b'
  ctx.font = `700 40px ${FONT}`
  ctx.fillText(name, 192, 138, 350)
  ctx.fillStyle = '#6b7280'
  ctx.font = `400 24px ${FONT}`
  ctx.fillText(host, 192, 196, 350)
}

/** The sign over a station: its name and one live line; amber when it wants a look. 256 × 128. */
export function drawSign(ctx: CanvasRenderingContext2D, name: string, line: string, alert: boolean) {
  ctx.fillStyle = alert ? '#fff4d6' : '#ffffff'
  ctx.fillRect(0, 0, 256, 128)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#1f2430'
  ctx.font = `700 34px ${FONT}`
  ctx.fillText(name, 128, line ? 56 : 76, 236)
  ctx.fillStyle = alert ? '#8a5a00' : '#6b7280'
  ctx.font = `500 26px ${FONT}`
  if (line) ctx.fillText(line, 128, 100, 236)
}
