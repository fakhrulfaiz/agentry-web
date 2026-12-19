import { jsonError } from '@/server/agentry'
import { authFailure, requireCredential } from '@/server/require-auth'
import { checkCsrf } from '@/server/csrf'
import { readSheetFileServer, SheetImportError } from '@/chat/sheet-import-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_FILE_BYTES = 64 * 1024 * 1024

/** Parses an uploaded spreadsheet server-side (so the browser does not parse large xlsx files). */
export async function POST(req: Request): Promise<Response> {
  let auth: Awaited<ReturnType<typeof requireCredential>>
  try { auth = await requireCredential() } catch (error) { return authFailure(error) }
  if (!checkCsrf(req, auth.session)) return jsonError(403, 'invalid_csrf')
  const name = new URL(req.url).searchParams.get('name') ?? 'import.xlsx'
  const bytes = new Uint8Array(await req.arrayBuffer())
  if (bytes.byteLength > MAX_FILE_BYTES) return jsonError(413, 'This file is too big to open here.')
  try {
    const result = await readSheetFileServer(name, bytes, { full: true })
    return Response.json(result, { headers: { 'cache-control': 'no-store' } })
  } catch (error) {
    if (error instanceof SheetImportError) return jsonError(422, error.message)
    return jsonError(500, 'Could not open this file.')
  }
}
