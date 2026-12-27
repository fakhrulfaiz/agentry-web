/**
 * What a page and Agentry Link say to each other while a person controls a shared window by hand. Everything between them
 * only carries it: it cannot read, change, add or repeat any of it. The page's half of `link/sealed.mjs` in
 * agentry-sandbox, where the whole exchange is described: change both together.
 */
const CURVE = { name: 'ECDH', namedCurve: 'P-256' }
const RANDOM_BYTES = 32
const KEY_BYTES = 65

export interface Sealed { t: 'x'; d: string }
export interface Channel {
  /** Six digits that the person compares on both screens. */
  number: string
  seal(value: unknown): Promise<Sealed>
  open(message: unknown): Promise<unknown>
}

type Bytes = Uint8Array<ArrayBuffer>
const text = new TextEncoder()
const utf8 = (value: string): Bytes => new Uint8Array(text.encode(value))
const b64 = (data: ArrayBuffer | Bytes): string => btoa(String.fromCharCode(...new Uint8Array(data)))
const bytes = (value: unknown, length?: number): Bytes => {
  const data = Uint8Array.from(atob(typeof value === 'string' ? value : '?'), (c) => c.charCodeAt(0))
  if (length !== undefined && data.length !== length) throw new Error('length')
  return data
}
const sha = async (...parts: Uint8Array[]): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(parts.flatMap((part) => [...part]))))

/** A key that cannot be copied out of the browser it was made in. */
export const makeKey = (): Promise<CryptoKeyPair> => crypto.subtle.generateKey(CURVE, false, ['deriveBits'])

async function shared(mine: CryptoKeyPair, theirs: Bytes, about: Bytes, window: string) {
  const other = await crypto.subtle.importKey('raw', theirs, CURVE, false, [])
  const secret = await crypto.subtle.importKey('raw', await crypto.subtle.deriveBits({ name: 'ECDH', public: other }, mine.privateKey, 256), 'HKDF', false, ['deriveKey'])
  // The window is part of the keys, so nobody between can turn control to another one.
  const side = (who: 'page' | 'app') => crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: about, info: utf8(`agentry-link ${who} ${window}`) }, secret, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const digits = new DataView((await sha(utf8('agentry-link number'), about)).buffer).getBigUint64(0) % 1_000_000n
  return { page: await side('page'), app: await side('app'), number: String(digits).padStart(6, '0').replace(/^.../, '$& ') }
}

const counter = (n: number): Bytes => {
  const iv = new Uint8Array(12)
  new DataView(iv.buffer).setBigUint64(4, BigInt(n))
  return iv
}

/** The page's side. `hi` goes out first; `answer` takes what the app says to it. */
export async function pageSide(key: CryptoKeyPair, window: string): Promise<{ hi: unknown; answer(app: { key?: unknown; random?: unknown }): Promise<Channel & { me: unknown }> }> {
  const mine: Bytes = new Uint8Array(await crypto.subtle.exportKey('raw', key.publicKey))
  const random = crypto.getRandomValues(new Uint8Array(RANDOM_BYTES))
  return {
    hi: { t: 'hi', promise: b64(await sha(utf8('agentry-link promise'), mine, random)) },
    async answer(app) {
      const theirs = bytes(app.key, KEY_BYTES)
      const keys = await shared(key, theirs, await sha(mine, theirs, random, bytes(app.random, RANDOM_BYTES)), window)
      // Each message has the next number, so one that is missing, old or out of order cannot be opened.
      let sent = 0
      let got = 0
      const seal = async (value: unknown): Promise<Sealed> => {
        const iv = counter(sent++)
        return { t: 'x', d: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, keys.page, utf8(JSON.stringify(value)))) }
      }
      const open = async (message: unknown): Promise<unknown> => {
        const m = message as Partial<Sealed> | null
        if (m?.t !== 'x') throw new Error('not sealed')
        return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: counter(got++) }, keys.app, bytes(m.d))))
      }
      return { number: keys.number, seal, open, me: { t: 'me', key: b64(mine), random: b64(random), take: await seal({ k: 'take' }) } }
    },
  }
}
