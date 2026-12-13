'use client'

/** A bot's computer, standing beside its desk: its live desktop when there is one, else what and how it is. */
import { Billboard } from '@react-three/drei'
import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { isDragEnd } from './keys'
import { canvasTexture, drawComputer } from './decor-canvas'

export type ComputerScreen =
  | { url: string; intervalMs: number }
  | { title: string; detail: string; light: string }

const WIDTH = 1.7
const HEIGHT = WIDTH * (10 / 16)

export function DeskScreen({ screen, position, onOpen }: {
  /** A live picture (a `t=` stamp is added to every request), or words to show. */
  screen: ComputerScreen
  position: [number, number, number]
  onOpen(): void
}) {
  const url = 'url' in screen ? screen.url : null
  const intervalMs = 'url' in screen ? screen.intervalMs : 0
  const [picture, setTexture] = useState<THREE.Texture | null>(null)
  const words = 'title' in screen ? screen : null
  const title = words?.title
  const detail = words?.detail
  const light = words?.light
  const card = useMemo(
    () => (title === undefined ? null : canvasTexture(320, 200, (ctx) => drawComputer(ctx, title, detail!, light!))),
    [title, detail, light],
  )
  useEffect(() => () => card?.dispose(), [card])
  const texture = card ?? picture

  useEffect(() => {
    if (url === null) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const loader = new THREE.TextureLoader()
    const again = () => {
      if (alive) timer = setTimeout(load, intervalMs)
    }
    const load = () => {
      if (document.visibilityState !== 'visible') return again()
      loader.load(
        `${url}?t=${Date.now()}`,
        (next) => {
          if (!alive) return next.dispose()
          next.colorSpace = THREE.SRGBColorSpace
          setTexture((old) => {
            old?.dispose()
            return next
          })
          again()
        },
        undefined,
        again,
      )
    }
    load()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [url, intervalMs])

  return (
    <Billboard position={position}>
      <group
        onClick={(e) => {
          if (isDragEnd(e)) return
          e.stopPropagation()
          onOpen()
        }}
        onPointerOver={(e) => {
          e.stopPropagation()
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto'
        }}
      >
        <mesh>
          <planeGeometry args={[WIDTH + 0.1, HEIGHT + 0.1]} />
          <meshBasicMaterial color="#1f2430" />
        </mesh>
        <mesh position={[0, 0, 0.01]}>
          <planeGeometry args={[WIDTH, HEIGHT]} />
          {/* Remount once the first picture arrives, so the material compiles with a map. */}
          <meshBasicMaterial key={texture ? 'picture' : 'blank'} map={texture} color={texture ? '#ffffff' : '#39404f'} toneMapped={false} />
        </mesh>
      </group>
    </Billboard>
  )
}
