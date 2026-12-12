import type { IncomingMessage, ServerResponse } from 'node:http'

/** Gzips a JSON `/api/` answer for the browser; call before the response is written. */
export function gzipJson(req: IncomingMessage, res: ServerResponse): void
