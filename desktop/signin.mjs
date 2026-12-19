// Signs the window in to its own local web server with the local key, so the person never sees a sign-in page.
// The web server keeps the key only inside its encrypted session cookie (httpOnly); this only copies that cookie
// into the window's session. The key never reaches page JavaScript.

/** `name=value; Path=/; HttpOnly; ...` into the parts Electron's cookie jar needs. */
export function parseSetCookie(line) {
  const [pair, ...attrs] = line.split(';').map((p) => p.trim())
  const eq = pair.indexOf('=')
  if (eq <= 0) return null
  const cookie = { name: pair.slice(0, eq), value: pair.slice(eq + 1), httpOnly: false, secure: false, path: '/' }
  for (const attr of attrs) {
    const [k, v] = attr.split('=')
    const key = k.toLowerCase()
    if (key === 'httponly') cookie.httpOnly = true
    else if (key === 'secure') cookie.secure = true
    else if (key === 'path' && v) cookie.path = v
    else if (key === 'max-age' && v) cookie.expirationDate = Math.floor(Date.now() / 1000) + Number(v)
    else if (key === 'samesite' && v) cookie.sameSite = v.toLowerCase() === 'strict' ? 'strict' : v.toLowerCase() === 'none' ? 'no_restriction' : 'lax'
  }
  return cookie
}

export class SignInError extends Error {
  /** @param {'key-rejected' | 'unreachable' | 'failed'} kind */
  constructor(kind, status) { super(`Sign-in failed (${kind}${status ? ` ${status}` : ''})`); this.name = 'SignInError'; this.kind = kind }
}

/**
 * `headers` carries the launch capability (the web child refuses requests without it). A server's key is only ever
 * in this request's body: the web server checks it once with the API and keeps it in the sealed session cookie.
 * @param {{ webUrl: string, key: string, cookies: { set(c: object): Promise<void> }, fetch?: typeof fetch, headers?: Record<string, string> }} deps
 */
export async function signIn({ webUrl, key, cookies, fetch: doFetch = fetch, headers = {} }) {
  const res = await doFetch(`${webUrl}/api/auth/apikey`, {
    method: 'POST', redirect: 'manual',
    headers: { ...headers, 'content-type': 'application/json', origin: webUrl },
    body: JSON.stringify({ key }),
  })
  if (res.status === 401) throw new SignInError('key-rejected', 401)
  if (res.status === 502) throw new SignInError('unreachable', 502)
  if (res.status !== 303) throw new SignInError('failed', res.status)
  for (const line of res.headers.getSetCookie()) {
    const cookie = parseSetCookie(line)
    if (cookie) await cookies.set({ url: webUrl, ...cookie })
  }
}
