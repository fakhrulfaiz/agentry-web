import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { makeKey } from '@/computers/sealed'
import { type ControlState, takeControl } from '@/computers/window-control'
import { screenOpener } from '@/computers/window-video'
import { linkAppSide } from '../helpers/link-app-side'

class FakeSocket {
  static last: FakeSocket
  sent: Record<string, never>[] = []
  onopen?: () => void
  onmessage?: (event: { data: string }) => void
  onclose?: () => void
  constructor() { FakeSocket.last = this }
  send(data: string) { this.sent.push(JSON.parse(data) as Record<string, never>) }
  close() { this.onclose?.() }
  tell(message: unknown) { this.onmessage?.({ data: JSON.stringify(message) }) }
}
beforeEach(() => { vi.stubGlobal('WebSocket', FakeSocket) })
afterEach(() => { vi.unstubAllGlobals() })

const begin = (window = 'win_a') => {
  const told: ControlState[] = []
  const control = takeControl('ws://x', window, (state) => told.push(state), makeKey)
  return { told, control, socket: FakeSocket.last }
}

it('shows the number of that computer, begins when it is allowed there, and sends only sealed events', async () => {
  const { told, control, socket } = begin()
  socket.onopen!()
  await expect.poll(() => socket.sent.length).toBe(1)
  const app = await linkAppSide('win_a', socket.sent[0] as never)
  socket.tell(app.app)
  await expect.poll(() => socket.sent.length).toBe(2)
  const channel = await app.check(socket.sent[1] as never)
  expect(channel.take).toEqual({ k: 'take' })
  socket.tell({ t: 'ask' })
  await expect.poll(() => told.at(-1)).toEqual({ is: 'asking', number: channel.number })
  socket.tell(await channel.seal({ k: 'on' }))
  await expect.poll(() => told.at(-1)).toEqual({ is: 'on' })
  control.send({ k: 'text', text: 'secret' })
  await expect.poll(() => socket.sent.length).toBe(3)
  expect(JSON.stringify(socket.sent)).not.toContain('secret')
  expect(await channel.open(socket.sent[2] as never)).toEqual({ k: 'text', text: 'secret' })
  socket.tell(await channel.seal({ k: 'off', why: 'idle' }))
  await expect.poll(() => told.at(-1)).toEqual({ is: 'over', why: 'idle' })
})

it('ends when somebody between forges a message, and tells a refused start from a lost line', async () => {
  const { told, socket } = begin()
  socket.onopen!()
  await expect.poll(() => socket.sent.length).toBe(1)
  const app = await linkAppSide('win_other', socket.sent[0] as never)
  socket.tell(app.app)
  await expect.poll(() => socket.sent.length).toBe(2)
  // Keys made for another window do not open anything here.
  await expect(app.check(socket.sent[1] as never)).rejects.toThrow()
  socket.tell({ t: 'x', d: btoa('not sealed by that computer') })
  await expect.poll(() => told.at(-1)).toEqual({ is: 'over', why: 'lost' })

  const refused = begin()
  refused.socket.close()
  await expect.poll(() => refused.told.at(-1)).toEqual({ is: 'over', why: 'unable' })
})

it('opens the sealed picture of a whole screen with the key it was told, and no other', async () => {
  const [key, other] = [crypto.getRandomValues(new Uint8Array(32)), crypto.getRandomValues(new Uint8Array(32))]
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const made = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt'])
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, made, new TextEncoder().encode('picture')))
  const data = new Uint8Array([...new Uint8Array(9), ...iv, ...sealed]).buffer
  const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
  expect(new TextDecoder().decode(await (await screenOpener(b64(key)))(data))).toBe('picture')
  await expect((await screenOpener(b64(other)))(data)).rejects.toThrow()
})
