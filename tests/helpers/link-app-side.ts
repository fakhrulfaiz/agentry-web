/** Agentry Link's half of the sealed channel, as in agentry-sandbox `link/sealed.mjs` (`appSide`), to test the page's half against. */
const CURVE = { name: 'ECDH', namedCurve: 'P-256' }
type Bytes = Uint8Array<ArrayBuffer>
const utf8 = (value: string): Bytes => new Uint8Array(new TextEncoder().encode(value))
const b64 = (data: ArrayBuffer | Bytes) => Buffer.from(new Uint8Array(data)).toString('base64')
const bytes = (value: string): Bytes => new Uint8Array(Buffer.from(value, 'base64'))
const sha = async (...parts: Uint8Array[]): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(Buffer.concat(parts))))
const counter = (n: number): Bytes => { const iv = new Uint8Array(12); new DataView(iv.buffer).setBigUint64(4, BigInt(n)); return iv }

export async function linkAppSide(window: string, hi: { promise: string }) {
  const key = await crypto.subtle.generateKey(CURVE, false, ['deriveBits'])
  const mine: Bytes = new Uint8Array(await crypto.subtle.exportKey('raw', key.publicKey))
  const random = crypto.getRandomValues(new Uint8Array(32))
  return {
    app: { t: 'app', key: b64(mine), random: b64(random) },
    async check(me: { key: string; random: string; take: { d: string } }) {
      const [theirs, their] = [bytes(me.key), bytes(me.random)]
      if (b64(await sha(utf8('agentry-link promise'), theirs, their)) !== hi.promise) throw new Error('not the key it promised')
      const about = await sha(theirs, mine, their, random)
      const other = await crypto.subtle.importKey('raw', theirs, CURVE, false, [])
      const secret = await crypto.subtle.importKey('raw', await crypto.subtle.deriveBits({ name: 'ECDH', public: other }, key.privateKey, 256), 'HKDF', false, ['deriveKey'])
      const side = (who: string) => crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: about, info: utf8(`agentry-link ${who} ${window}`) }, secret, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
      const [page, app] = [await side('page'), await side('app')]
      let [sent, got] = [0, 0]
      const open = async (m: { d: string }): Promise<unknown> => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: counter(got++) }, page, bytes(m.d))))
      const seal = async (value: unknown) => ({ t: 'x', d: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: counter(sent++) }, app, utf8(JSON.stringify(value)))) })
      const digits = new DataView((await sha(utf8('agentry-link number'), about)).buffer).getBigUint64(0) % 1_000_000n
      return { open, seal, take: await open(me.take), number: String(digits).padStart(6, '0').replace(/^.../, '$& ') }
    },
  }
}
