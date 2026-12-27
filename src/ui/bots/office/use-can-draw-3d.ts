import { useSyncExternalStore } from 'react'

let known: boolean | undefined

/** Whether this browser can draw a 3D scene (asked once; a missing or blocked graphics driver says no). */
function canDraw3d(): boolean {
  if (known !== undefined) return known
  try {
    const context = document.createElement('canvas').getContext('webgl2')
    known = context !== null
    context?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    known = false
  }
  return known
}

const never = () => () => {}

/** True until the browser says otherwise, so the scene is not held back by the check. */
export const useCanDraw3d = (): boolean => useSyncExternalStore(never, canDraw3d, () => true)
