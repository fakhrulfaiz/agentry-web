/** The opening camera: tilted 45 degrees, as close as keeps the whole room (floor and walls) in view. */
import { WORLD_H, WORLD_W } from './layout'

export const CAMERA_FOV = 35
export const WALL_HEIGHT = 3.8
const MARGIN = 0.96
const TILT = Math.PI / 4

export function fitCamera(aspect: number): { position: [number, number, number]; target: [number, number, number] } {
  const tan = Math.tan((CAMERA_FOV * Math.PI) / 360)
  const sin = Math.sin(TILT)
  const cos = Math.cos(TILT)
  const corners: [number, number, number][] = []
  for (const x of [-WORLD_W / 2, WORLD_W / 2]) for (const y of [0, WALL_HEIGHT]) for (const z of [-WORLD_H / 2, WORLD_H / 2]) corners.push([x, y, z])
  const fits = (distance: number) =>
    corners.every(([x, y, z]) => {
      // Camera at (0, d sin, d cos) looking at the origin: depth along the view, then across and up.
      const dy = y - distance * sin
      const dz = z - distance * cos
      const depth = dy * -sin + dz * -cos
      const up = dy * cos + dz * -sin
      return depth > 0 && Math.abs(x) / depth / (tan * aspect) <= MARGIN && Math.abs(up) / depth / tan <= MARGIN
    })
  let near = 1
  let far = 400
  for (let i = 0; i < 40; i++) {
    const middle = (near + far) / 2
    if (fits(middle)) far = middle
    else near = middle
  }
  return { position: [0, far * sin, far * cos], target: [0, 0, 0] }
}
