'use client'

/** A small floor plan in the corner: every bot as a dot, you as a ring; click it to go there. */
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, type RefObject } from 'react'
import { CEO_OFFICE, CANVAS_W, DIVIDER_X, DOOR_Y_MAX, DOOR_Y_MIN } from './layout'
import type { MapSnapshot } from './office-map'
import { rackPosition } from './racks'
import { STATIONS } from './station-spots'

const MAX_W = 188
const MAX_H = 240
const styles = stylex.create({
  map: {
    position: 'absolute',
    insetInlineStart: 12,
    insetBlockEnd: 12,
    cursor: 'crosshair',
    borderRadius: radiusVars['--radius-container'],
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
    backgroundColor: colorVars['--color-background-surface'],
    color: colorVars['--color-text-secondary'],
    textDecorationColor: colorVars['--color-text-primary'],
    // Above the 3D name tags.
    zIndex: 100000000,
  },
  size: (inlineSize: number, blockSize: number) => ({ inlineSize, blockSize }),
})

/** The room's plan at `depth`: a deeper room gets a taller map, kept within its box. */
export function mapSize(depth: number): { w: number; h: number; k: number } {
  const k = Math.min(MAX_W / CANVAS_W, MAX_H / depth)
  return { w: Math.round(CANVAS_W * k), h: Math.round(depth * k), k }
}

export function OfficeMap({ depth, racks = 0, snapshotRef, onPick }: { depth: number; racks?: number; snapshotRef: RefObject<MapSnapshot>; onPick(x: number, y: number): void }) {
  const { w: SIZE_W, h: SIZE_H, k } = mapSize(depth)
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = SIZE_W * dpr
    canvas.height = SIZE_H * dpr
    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const css = getComputedStyle(canvas)
      // The theme's colours, as the browser resolves them on this canvas.
      const surface = css.backgroundColor
      const line = css.borderTopColor
      const quiet = css.color
      const strong = css.textDecorationColor
      ctx.fillStyle = surface
      ctx.fillRect(0, 0, SIZE_W, SIZE_H)
      ctx.strokeStyle = line
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(DIVIDER_X * k, 0)
      ctx.lineTo(DIVIDER_X * k, DOOR_Y_MIN * k)
      ctx.moveTo(DIVIDER_X * k, DOOR_Y_MAX * k)
      ctx.lineTo(DIVIDER_X * k, SIZE_H)
      ctx.strokeRect(CEO_OFFICE.minX * k, CEO_OFFICE.minY * k, (CEO_OFFICE.maxX - CEO_OFFICE.minX) * k, (CEO_OFFICE.maxY - CEO_OFFICE.minY) * k)
      ctx.stroke()
      ctx.fillStyle = quiet
      for (let i = 0; i < racks; i++) ctx.fillRect(rackPosition(i).x * k - 2, rackPosition(i).y * k - 3, 4, 6)
      for (const station of STATIONS) ctx.fillRect(station.x * k - 2, station.y * k - 2, 4, 4)
      const snap = snapshotRef.current
      for (const dot of snap.dots) {
        ctx.fillStyle = dot.color
        ctx.beginPath()
        ctx.arc(dot.x * k, dot.y * k, 3.2, 0, Math.PI * 2)
        ctx.fill()
      }
      if (snap.you) {
        ctx.strokeStyle = strong
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(snap.you.x * k, snap.you.y * k, 5, 0, Math.PI * 2)
        ctx.stroke()
      }
    }
    draw()
    const timer = setInterval(draw, 120)
    return () => clearInterval(timer)
  }, [snapshotRef, SIZE_W, SIZE_H, k, racks])

  return (
    <canvas
      ref={ref}
      aria-label="Office map: click to go there"
      width={SIZE_W}
      height={SIZE_H}
      {...stylex.props(styles.map, styles.size(SIZE_W, SIZE_H))}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect()
        onPick(((e.clientX - box.left) / box.width) * CANVAS_W, ((e.clientY - box.top) / box.height) * depth)
      }}
    />
  )
}
