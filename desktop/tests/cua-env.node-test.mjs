import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cuaEnv } from '../env.mjs'

test('the screen driver is told to work on Wayland, and only there', () => {
  assert.deepEqual(cuaEnv({ XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0' }), { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0', CUA_DRIVER_RS_ENABLE_WAYLAND: '1', CUA_DRIVER_RS_TELEMETRY_ENABLED: '0' })
  assert.deepEqual(cuaEnv({ XDG_SESSION_TYPE: 'x11', DISPLAY: ':0', SECRET: 'x' }), { XDG_SESSION_TYPE: 'x11', DISPLAY: ':0', CUA_DRIVER_RS_TELEMETRY_ENABLED: '0' })
})
