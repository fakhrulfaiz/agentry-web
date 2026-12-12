// Gzips JSON answers of /api/ for the browser. It has to happen here, around Next: Next removes
// `content-encoding` from whatever an API route returns. Streams, files and pages pass through.
import { createGzip } from 'node:zlib'

/**
 * Call before the response is written; it wraps `writeHead`, `write` and `end`.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
export function gzipJson(req, res) {
  if (!req.url?.startsWith('/api/') || req.method === 'HEAD' || !/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) return
  const writeHead = res.writeHead.bind(res)
  const write = res.write.bind(res)
  const end = res.end.bind(res)
  let decided = false
  let gzip

  // Once, when the headers are about to go out.
  const decide = () => {
    if (decided) return
    decided = true
    const type = String(res.getHeader('content-type') ?? '')
    if (!type.startsWith('application/json') || res.getHeader('content-encoding') || res.getHeader('content-disposition') || [204, 206, 304].includes(res.statusCode)) return
    res.removeHeader('content-length')
    res.setHeader('content-encoding', 'gzip')
    res.appendHeader('vary', 'accept-encoding')
    gzip = createGzip()
    gzip.on('data', (chunk) => { if (!write(chunk)) { gzip.pause(); res.once('drain', () => gzip.resume()) } })
    gzip.on('end', () => end())
    // A writer that was told to wait listens on the response.
    gzip.on('drain', () => res.emit('drain'))
  }

  res.writeHead = (status, message, headers) => {
    const extra = typeof message === 'string' ? headers : message
    if (Array.isArray(extra)) {
      for (let i = 0; i < extra.length; i += 2) res.removeHeader(extra[i])
      for (let i = 0; i < extra.length; i += 2) res.appendHeader(extra[i], extra[i + 1])
    } else {
      for (const [name, value] of Object.entries(extra ?? {})) res.setHeader(name, value)
    }
    res.statusCode = status
    decide()
    return typeof message === 'string' ? writeHead(status, message) : writeHead(status)
  }
  res.write = (chunk, encoding, callback) => {
    decide()
    return gzip ? gzip.write(chunk, encoding, callback) : write(chunk, encoding, callback)
  }
  res.end = (chunk, encoding, callback) => {
    decide()
    if (!gzip) return end(chunk, encoding, callback)
    const done = [chunk, encoding, callback].find((a) => typeof a === 'function')
    if (done) res.once('finish', done)
    if (chunk !== undefined && typeof chunk !== 'function') gzip.end(chunk, typeof encoding === 'string' ? encoding : undefined)
    else gzip.end()
    return res
  }
}
