import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CAMERA_FOV, fitCamera, maxCameraDistance, WALL_HEIGHT } from '@/ui/bots/office/camera-fit'
import { daylightAt } from '@/ui/bots/office/daylight'
import { frontZ, WORLD_H, WORLD_W } from '@/ui/bots/office/layout'

describe('fitCamera', () => {
  const cases = [1220, 2600].flatMap((depth) => [0.6, 1.3, 1.8, 2.4].map((aspect) => [aspect, depth] as const))
  it.each(cases)('keeps the whole room in view at aspect %s and depth %s', (aspect, depth) => {
    const { position, target } = fitCamera(aspect, depth)
    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, aspect, 1, 1000)
    camera.position.set(...position)
    camera.lookAt(...target)
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
    for (const x of [-WORLD_W / 2, WORLD_W / 2]) {
      for (const y of [0, WALL_HEIGHT]) {
        for (const z of [-WORLD_H / 2, frontZ(depth)]) {
          const p = new THREE.Vector3(x, y, z).project(camera)
          expect(Math.abs(p.x)).toBeLessThanOrEqual(0.961)
          expect(Math.abs(p.y)).toBeLessThanOrEqual(0.961)
          expect(p.z).toBeLessThan(1)
        }
      }
    }
  })
})

describe('daylightAt', () => {
  it('has the same dark palette at noon and midnight', () => {
    expect(daylightAt(12, true)).toEqual(daylightAt(0, true))
  })

  it('is never dim in the light theme', () => {
    for (let hour = 0; hour < 24; hour += 0.5) expect(daylightAt(hour, false).level).toBeGreaterThanOrEqual(0.7)
  })
})

it('lets the view go out as far as the room needs in a narrow window', () => {
  for (const aspect of [0.45, 0.8, 1.7]) {
    const { position, target } = fitCamera(aspect, 2600)
    expect(maxCameraDistance(aspect, 2600)).toBeGreaterThan(Math.hypot(position[1] - target[1], position[2] - target[2]))
  }
  expect(maxCameraDistance(1.7)).toBe(80)
})
