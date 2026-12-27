/**
 * Control by hand of a window that the person shares from their own computer: asks for it, waits until it is allowed
 * there, and sends the mouse and the keyboard, sealed for Agentry Link (`sealed.ts`). Browser only.
 */
import { makeKey, pageSide, type Channel } from './sealed'

/** Why it ended or never began: Agentry Link's own words, `lost` for a broken connection, `unable` when it was refused on the way. */
export type EndedWhy = 'off' | 'screen' | 'busy' | 'refused' | 'closed' | 'minimized' | 'idle' | 'locked' | 'stopped' | 'back' | 'lost' | 'unable'
export type ControlState = { is: 'asking'; number?: string } | { is: 'on'; waiting?: boolean } | { is: 'watching'; key: string; why?: EndedWhy } | { is: 'over'; why: EndedWhy }

/** A place in the picture, from 0 to 1, and the size of the picture it was in. */
export interface Place { x: number; y: number; w: number; h: number }
export type ControlEvent =
  | ({ k: 'move' | 'up' } & Place)
  | ({ k: 'down'; b: number; m: string[] } & Place)
  | ({ k: 'wheel'; dx: number; dy: number; m: string[] } & Place)
  | { k: 'text'; text: string }
  | { k: 'key'; key: string }
  | { k: 'back' }
  | { k: 'take' }

export interface WindowControl { send(event: ControlEvent): void; end(): void }

/** The question at that computer is open for a minute. */
const ANSWER_MS = 75_000

/** The address of one shared window on this app's own origin. */
export const windowSocketUrl = (computer: string, window: string, kind: 'live' | 'control'): string =>
  `${globalThis.location.protocol === 'https:' ? 'wss' : 'ws'}://${globalThis.location.host}/api/agentry-ws/window?${new URLSearchParams({ computer, window, kind })}`

/** The key of this browser. It is kept, so that the person at the computer is asked once and not each time. */
async function browserKey(): Promise<CryptoKeyPair> {
  const db = await new Promise<IDBDatabase>((done, fail) => {
    const open = indexedDB.open('agentry-link', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('keys')
    open.onsuccess = () => done(open.result)
    open.onerror = () => fail(open.error)
  })
  const ask = <T>(mode: IDBTransactionMode, run: (keys: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((done, fail) => {
    const asked = run(db.transaction('keys', mode).objectStore('keys'))
    asked.onsuccess = () => done(asked.result)
    asked.onerror = () => fail(asked.error)
  })
  try {
    const kept = await ask<CryptoKeyPair | undefined>('readonly', (keys) => keys.get('browser'))
    if (kept) return kept
    const made = await makeKey()
    await ask('readwrite', (keys) => keys.put(made, 'browser'))
    return made
  } finally {
    db.close()
  }
}

/**
 * Asks for control of a window. Of a whole screen it asks to see it: the state is then `watching`, with the key of its
 * picture, and `take` asks for control. When that ends, watching goes on.
 */
export function takeControl(url: string, window: string, say: (state: ControlState) => void, keyOf: () => Promise<CryptoKeyPair> = browserKey): WindowControl {
  const socket = new WebSocket(url)
  let channel: Channel | undefined
  let opened = false
  /** Set for a whole screen, once this browser may see it. */
  let picture: string | undefined
  let over = false
  /** Until the person at that computer is done. */
  let waiting: ReturnType<typeof setTimeout> | undefined
  const end = (why: EndedWhy) => {
    if (over) return
    over = true
    clearTimeout(late)
    socket.close()
    say({ is: 'over', why })
  }
  // One after the other: every message has the next number.
  let last: Promise<unknown> = Promise.resolve()
  const inOrder = (run: () => Promise<unknown>) => {
    last = last.then(async () => { if (!over) await run() })
    last.catch(() => end('lost'))
  }
  const sendRaw = (message: unknown) => socket.send(JSON.stringify(message))
  const late = setTimeout(() => end('lost'), ANSWER_MS)
  const side = keyOf().then((key) => pageSide(key, window))
  side.catch(() => end('lost'))
  socket.onopen = () => { opened = true; inOrder(async () => sendRaw((await side).hi)) }
  socket.onmessage = ({ data }: MessageEvent<string>) => inOrder(async () => {
    const m = JSON.parse(data) as { t: string; why?: EndedWhy; key?: unknown; random?: unknown }
    if (m.t === 'no') return end(m.why ?? 'lost')
    if (m.t === 'app' && channel === undefined) {
      const made = await (await side).answer(m)
      channel = made
      return sendRaw(made.me)
    }
    if (m.t === 'ask') return say({ is: 'asking', number: channel!.number })
    const event = (await channel!.open(m)) as { k: string; why?: EndedWhy; ms?: number; key?: string }
    if (event.k === 'see' && event.key !== undefined) {
      clearTimeout(late)
      picture = event.key
      return say({ is: 'watching', key: picture })
    }
    if (event.k === 'on') {
      clearTimeout(late)
      say({ is: 'on' })
    }
    if (event.k === 'off') {
      clearTimeout(waiting)
      if (picture === undefined) return end(event.why ?? 'lost')
      say({ is: 'watching', key: picture, why: event.why ?? 'lost' })
    }
    if (event.k === 'wait') {
      say({ is: 'on', waiting: true })
      clearTimeout(waiting)
      waiting = setTimeout(() => { if (!over) say({ is: 'on' }) }, event.ms)
    }
  })
  socket.onclose = () => void last.catch(() => undefined).then(() => end(opened ? 'lost' : 'unable'))
  say({ is: 'asking' })
  return {
    send: (event) => inOrder(async () => { if (channel !== undefined) sendRaw(await channel.seal(event)) }),
    end: () => {
      over = true
      clearTimeout(late)
      socket.close()
    },
  }
}

const NAMED: Record<string, string> = {
  Enter: 'Return', Escape: 'Escape', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Home: 'Home', End: 'End',
  PageUp: 'PageUp', PageDown: 'PageDown', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
}

/** The keys held down with a click or another key. ⌘ counts as Ctrl. */
export const held = (e: Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>): string[] =>
  [(e.ctrlKey || e.metaKey) && 'ctrl', e.shiftKey && 'shift', e.altKey && 'alt'].filter((m) => m !== false)

/** A key press as an event: letters as text, so that any keyboard layout works, and shortcuts as keys. */
export function pressed(e: KeyboardEvent): ControlEvent | undefined {
  if (e.key.length === 1 && (e.getModifierState('AltGraph') || !(e.ctrlKey || e.metaKey || e.altKey))) return { k: 'text', text: e.key }
  const key = NAMED[e.key] ?? (/^F([1-9]|1[0-2])$/.test(e.key) ? e.key : undefined) ?? /^(?:Key|Digit)(.)$/.exec(e.code)?.[1] ?? (e.code === 'Space' ? 'Space' : undefined)
  return key === undefined ? undefined : { k: 'key', key: [...held(e), key].join('+') }
}
