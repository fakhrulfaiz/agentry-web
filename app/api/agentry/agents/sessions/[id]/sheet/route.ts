import { agentryHeaders, agentryUrl, jsonError } from '@/server/agentry'
import { ID_SEGMENT, allowedPath } from '@/server/allowlist'
import { sanitizeArtifactSegments } from '@/server/artifact-bytes'
import { authFailure, requireCredential } from '@/server/require-auth'
import { signedOut } from '@/server/upstream'
import { readSheetFileServer, mergeSheetFileServer, SheetImportError } from '@/chat/sheet-import-server'
import { fileVersion } from '@/chat/sheet-file'
import { checkCsrf } from '@/server/csrf'
import { parseWorkbook, diffWorkbook, type WorkbookPatch } from '@/chat/sheet'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Parses a workspace spreadsheet server-side and returns the capped workbook JSON (so the browser does not parse it). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params
  const raw = new URL(req.url).searchParams.get('path') ?? ''
  const segments = raw.split('/').filter((s) => s.length > 0)
  const relative = sanitizeArtifactSegments(segments)
  const apiPath = allowedPath('GET', `/agents/sessions/${id}/artifacts`)
  if (relative === undefined || apiPath === null || !ID_SEGMENT.test(id)) return jsonError(404, 'not_found')

  let auth: Awaited<ReturnType<typeof requireCredential>>
  try {
    auth = await requireCredential()
  } catch (error) {
    return authFailure(error)
  }

  const upstreamPath = `/agents/sessions/${encodeURIComponent(id)}/artifacts/${segments
    .map((segment) => encodeURIComponent(segment))
    .join('/')}`
  let upstream: Response
  try {
    upstream = await fetch(agentryUrl(upstreamPath), {
      method: 'GET',
      headers: agentryHeaders(auth.authorization, { accept: '*/*' }),
      signal: req.signal,
      cache: 'no-store',
    })
  } catch (error) {
    if (req.signal.aborted) throw error
    return jsonError(502, 'upstream_unavailable')
  }
  if (upstream.status === 401) {
    await upstream.body?.cancel()
    return signedOut(auth.session)
  }
  if (!upstream.ok) {
    const body = await upstream.text().catch(() => '')
    return new Response(body || JSON.stringify({ error: 'not_found' }), { status: upstream.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
  }
  const bytes = new Uint8Array(await upstream.arrayBuffer())
  try {
    const result = await readSheetFileServer(relative, bytes)
    return Response.json({ ...result, version: fileVersion(bytes) }, { headers: { 'cache-control': 'no-store' } })
  } catch (error) {
    if (error instanceof SheetImportError) return jsonError(422, error.message)
    return jsonError(500, 'Could not open this file.')
  }
}

/** Merges an edited (possibly truncated) workbook into the original file and saves it back. */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params
  const url = new URL(req.url)
  const raw = url.searchParams.get('path') ?? ''
  const base = url.searchParams.get('base') ?? ''
  const segments = raw.split('/').filter((s) => s.length > 0)
  const relative = sanitizeArtifactSegments(segments)
  const apiPath = allowedPath('GET', `/agents/sessions/${id}/artifacts`)
  if (relative === undefined || apiPath === null || !ID_SEGMENT.test(id)) return jsonError(404, 'not_found')

  let auth: Awaited<ReturnType<typeof requireCredential>>
  try {
    auth = await requireCredential()
  } catch (error) {
    return authFailure(error)
  }
  if (!checkCsrf(req, auth.session)) return jsonError(403, 'invalid_csrf')

  let body: unknown
  try { body = await req.json() } catch { return jsonError(400, 'invalid_json') }
  const rawBody = body as { workbook?: unknown; patch?: unknown }
  let parsedWorkbook: ReturnType<typeof parseWorkbook> | null = null
  if (rawBody.patch && typeof rawBody.patch === 'object') {
    // patch will be applied after we load the original
    parsedWorkbook = null
  } else {
    const workbook = rawBody.workbook
    parsedWorkbook = typeof workbook === 'string' ? parseWorkbook(workbook) : (workbook && typeof workbook === 'object' ? parseWorkbook(JSON.stringify(workbook)) : null)
    if (!parsedWorkbook || !parsedWorkbook.ok) return jsonError(400, 'invalid_workbook')
  }

  const upstreamPath = `/agents/sessions/${encodeURIComponent(id)}/artifacts/${segments
    .map((segment) => encodeURIComponent(segment))
    .join('/')}`
  let upstream: Response
  try {
    upstream = await fetch(agentryUrl(upstreamPath), {
      method: 'GET',
      headers: agentryHeaders(auth.authorization, { accept: '*/*' }),
      signal: req.signal,
      cache: 'no-store',
    })
  } catch (error) {
    if (req.signal.aborted) throw error
    return jsonError(502, 'upstream_unavailable')
  }
  if (upstream.status === 401) {
    await upstream.body?.cancel()
    return signedOut(auth.session)
  }
  if (!upstream.ok) {
    await upstream.body?.cancel()
    return jsonError(upstream.status, 'not_found')
  }
  const original = new Uint8Array(await upstream.arrayBuffer())

  let merged: Uint8Array<ArrayBuffer>
  try {
    const shown = await readSheetFileServer(relative, original)
    if (!shown.editable) return jsonError(422, 'This file can only be viewed here.')
    const patch = parsedWorkbook?.ok ? diffWorkbook(shown.workbook, parsedWorkbook.workbook) : rawBody.patch as WorkbookPatch
    merged = await mergeSheetFileServer(relative, original, shown.workbook, patch)
  } catch (error) {
    if (error instanceof SheetImportError) return jsonError(422, error.message)
    return jsonError(500, 'Could not save the file.')
  }

  const query = new URLSearchParams({ base })
  let put: Response
  try {
    put = await fetch(agentryUrl(`${upstreamPath}?${query.toString()}`), {
      method: 'PUT',
      headers: agentryHeaders(auth.authorization, { 'content-type': 'application/octet-stream' }),
      body: merged as unknown as BodyInit,
      signal: req.signal,
      cache: 'no-store',
    })
  } catch (error) {
    if (req.signal.aborted) throw error
    return jsonError(502, 'upstream_unavailable')
  }
  if (put.status === 401) {
    await put.body?.cancel()
    return signedOut(auth.session)
  }
  if (put.status === 409) {
    await put.body?.cancel()
    return jsonError(409, 'conflict')
  }
  if (!put.ok) {
    await put.body?.cancel()
    return jsonError(put.status, 'Could not save the file.')
  }
  await put.body?.cancel()
  return Response.json({ version: fileVersion(merged) }, { headers: { 'cache-control': 'no-store' } })
}
