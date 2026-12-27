/** The parts of a page address the Browser tab shows in its toolbar. */
export interface BrowserAddress {
  host: string
  rest: string
  /** The original URL, only when it is safe to open in a new tab. */
  href: string | null
  isSecure: boolean
}

/**
 * Splits a web address into a host and the path/query/hash after it. Non-web addresses
 * (`about:blank`, `data:`, malformed URLs) stay readable text and are never linked.
 */
export function parseAddress(url: string): BrowserAddress {
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return {
        host: parsed.host,
        rest: `${parsed.pathname === '/' ? '' : parsed.pathname}${parsed.search}${parsed.hash}`,
        href: url,
        isSecure: parsed.protocol === 'https:',
      }
    }
  } catch {
    // Not a URL: fall through to the plain-text shape.
  }
  return { host: url, rest: '', href: null, isSecure: false }
}

/** What the address bar's search uses for words that are not an address. */
export const SEARCH_URL = 'https://duckduckgo.com/?q='

/**
 * What the person typed in the address bar, as a page to open: a web address as it is, a bare host (`example.com`,
 * `localhost:3000`) with https (http for localhost), anything else as a search. Empty or another scheme: null.
 */
export function addressFromInput(text: string): string | null {
  const typed = text.trim()
  if (typed === '') return null
  if (/^[a-z][a-z0-9+.-]*:\/\//iu.test(typed)) {
    try {
      const url = new URL(typed)
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
    } catch {
      return null
    }
  }
  const looksLikeHost = !/\s/u.test(typed) && (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/iu.test(typed) || /^[^/.\s]+\.[a-z]{2,}(:\d+)?(\/|$)/iu.test(typed) || /^[^/\s]+\.[^/\s]+\.[a-z]{2,}(:\d+)?(\/|$)/iu.test(typed))
  if (looksLikeHost) {
    const local = /^(localhost|127\.|\d{1,3}(\.\d{1,3}){3})/iu.test(typed)
    try { return new URL(`${local ? 'http' : 'https'}://${typed}`).href } catch { return null }
  }
  return `${SEARCH_URL}${encodeURIComponent(typed)}`
}
