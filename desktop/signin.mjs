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

/** @param {{ webUrl: string, key: string, cookies: { set(c: object): Promise<void> }, fetch?: typeof fetch }} deps */
export async function signIn({ webUrl, key, cookies, fetch: doFetch = fetch }) {
  const res = await doFetch(`${webUrl}/api/auth/apikey`, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/json', origin: webUrl },
    body: JSON.stringify({ key }),
  })
  if (res.status !== 303) throw new Error(`Sign-in answered ${res.status}`)
  for (const line of res.headers.getSetCookie()) {
    const cookie = parseSetCookie(line)
    if (cookie) await cookies.set({ url: webUrl, ...cookie })
  }
}
