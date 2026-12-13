'use client'

/** A small floor plan in the corner: every bot as a dot, you as a ring; click it to go there. */
import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, type RefObject } from 'react'
import { CEO_OFFICE, CANVAS_H, CANVAS_W, DIVIDER_X, DOOR_Y_MAX, DOOR_Y_MIN } from './layout'
import type { MapSnapshot } from './office-map'
import { STATIONS } from './station-spots'

const SIZE_W = 188
const SIZE_H = Math.round((SIZE_W * CANVAS_H) / CANVAS_W)
const styles = stylex.create({
  map: {
    position: 'absolute',
    insetInlineStart: 12,
    insetBlockEnd: 12,
    inlineSize: 188,
    blockSize: 122,
    cursor: 'crosshair',
    borderRadius: 8,
    // Above the 3D name tags.
    zIndex: 100000000,
  },
})

const k = SIZE_W / CANVAS_W

export function OfficeMap({ snapshotRef, onPick }: { snapshotRef: RefObject<MapSnapshot>; onPick(x: number, y: number): void }) {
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
      ctx.fillStyle = 'rgba(247,245,240,0.92)'
      ctx.fillRect(0, 0, SIZE_W, SIZE_H)
      ctx.strokeStyle = '#8a8f98'
      ctx.lineWidth = 1.5
      ctx.strokeRect(0.75, 0.75, SIZE_W - 1.5, SIZE_H - 1.5)
      ctx.beginPath()
      ctx.moveTo(DIVIDER_X * k, 0)
      ctx.lineTo(DIVIDER_X * k, DOOR_Y_MIN * k)
      ctx.moveTo(DIVIDER_X * k, DOOR_Y_MAX * k)
      ctx.lineTo(DIVIDER_X * k, SIZE_H)
      ctx.strokeRect(CEO_OFFICE.minX * k, CEO_OFFICE.minY * k, (CEO_OFFICE.maxX - CEO_OFFICE.minX) * k, (CEO_OFFICE.maxY - CEO_OFFICE.minY) * k)
      ctx.stroke()
      ctx.fillStyle = '#b9bec7'
      for (const station of STATIONS) ctx.fillRect(station.x * k - 2, station.y * k - 2, 4, 4)
      const snap = snapshotRef.current
      for (const dot of snap.dots) {
        ctx.fillStyle = dot.color
        ctx.beginPath()
        ctx.arc(dot.x * k, dot.y * k, 3.2, 0, Math.PI * 2)
        ctx.fill()
      }
      if (snap.you) {
        ctx.strokeStyle = '#19398d'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(snap.you.x * k, snap.you.y * k, 5, 0, Math.PI * 2)
        ctx.stroke()
      }
    }
    draw()
    const timer = setInterval(draw, 120)
    return () => clearInterval(timer)
  }, [snapshotRef])

  return (
    <canvas
      ref={ref}
      aria-label="Office map: click to go there"
      width={SIZE_W}
      height={SIZE_H}
      {...stylex.props(styles.map)}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect()
        onPick(((e.clientX - box.left) / box.width) * CANVAS_W, ((e.clientY - box.top) / box.height) * CANVAS_H)
      }}
    />
  )
}
