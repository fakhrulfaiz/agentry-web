'use client'

/**
 * The canvas: a website or slides beside the chat, shown while the model writes them (`CanvasView`, a tab of the
 * preview panel) and opened by itself for a call being written (`CanvasAutoOpen`). Reads the chat's `canvas` groups.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { Link } from '@astryxdesign/core/Link'
import { ArrowDownTrayIcon, ArrowPathIcon, ArrowTopRightOnSquareIcon, ArrowUpTrayIcon, ChartBarIcon, ChartPieIcon, ChevronLeftIcon, ChevronRightIcon, CodeBracketIcon, ComputerDesktopIcon, DevicePhoneMobileIcon, DeviceTabletIcon, EyeIcon, PencilIcon, PresentationChartBarIcon, TableCellsIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, api, csrfToken, CSRF_HEADER } from '@/api/client'
import type { PublishDestinationList, PublishedSite, SessionApp, VaultSecretList } from '@/api/types'
import { standaloneHtml } from '@/chat/deck'
import { applyTextEdits, editableSource, type TextEdit } from '@/chat/app-edit'
import { displayTitle } from '@/chat/display-title'
import { blankDoc, docHtml } from '@/chat/doc'
import { blankSheetJson, normalizeWorkbookJson, parseWorkbook, sheetFileName, workbookToCsv } from '@/chat/sheet'
import { cellsWritten } from '@/chat/sheet-live'
import { canvasGroupOf, type CanvasGroup } from '@/chat/canvas'
import { usePanelConversation } from '@/chat/panel-data'
import { usePreviewPanel } from '@/preview/store'
import { AppBuilding, downloadApp, downloadDoc, saveBytes } from '@/ui/chat/AppCard'
import { PublishDialog } from '@/ui/published/PublishDialog'
import { AppFrame } from '@/ui/shared/AppFrame'
import { CopyButton } from '@/ui/shared/CopyButton'
import { WorkingVeil } from '@/ui/shared/WorkingVeil'
import { FullscreenFrame } from '@/ui/shared/FullscreenFrame'
import { useStoredChoice } from '@/ui/shared/FilterChips'
import { CodeBlock } from '@/ui/preview/renderers'
import { normalizeDoc } from '@/ui/preview/doc-schema'
import { DocEditor, type DocSaveResult } from '@/ui/preview/DocEditor'
import { DeckEditor } from '@/ui/preview/DeckEditor'
import { blankDeck, deckHtml } from '@/chat/slide-deck'
import { canvasSeed, dropCanvasSeed } from '@/chat/canvas-seed'
import { shownOf } from '@/chat/sheet-import'
import { SHEET_STATUS_WORDS, SheetEditor, type SheetControl, type SheetStatus, type SheetView } from '@/ui/preview/SheetEditor'

/** The stored copy is the agent's last text when they agree once both are written the way the editor writes them. */
function sameDoc(stored: string, last: string | undefined, kind: string | undefined): boolean {
  if (last === undefined) return false
  if (stored === last) return true
  if (kind === 'sheet') { const a = normalizeWorkbookJson(stored); return a !== null && a === normalizeWorkbookJson(last) }
  // Colour, size and alignment are not in the normalized text, so a styled copy only matches itself.
  if (kind === 'deck') return deckHtml(stored) === deckHtml(last)
  if (kind !== 'doc') return false
  const html = docHtml(stored)
  return !html.includes('style="') && normalizeDoc(html) === normalizeDoc(docHtml(last))
}

const SHEET_PHRASES = ['Thinking…', 'Planning the sheet…', 'Getting the first cells ready…', 'Still working…']

const PREFIX = 'canvas:'
/** The id of the version a person's edit makes (a call id is never this). */
const EDIT_ID = 'edit'
/** A view of an app by its id, for one the chat's calls never made (a blank document made by hand). */
const APP_PART = 'app:'
export const canvasViewKey = (groupKey: string): string => `${PREFIX}${groupKey}`
export const appViewKey = (appId: string): string => `${PREFIX}${APP_PART}${appId}`
export const isCanvasViewKey = (key: string): boolean => key.startsWith(PREFIX)

/** Widths a page can be shown at (pixels; `null` fills the panel). */
export const DEVICES = { desktop: null, tablet: 768, phone: 390 } as const
const DEVICE_IDS = ['desktop', 'tablet', 'phone'] as const

const styles = stylex.create({
  toolbar: { paddingBlockEnd: 8, flexShrink: 0 },
  box: { flexGrow: 1, minBlockSize: 0, marginInline: 'auto' },
  code: { flexGrow: 1, minBlockSize: 0, overflow: 'auto' },
  header: { paddingBlockEnd: 8, flexShrink: 0 },
  title: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minInlineSize: 96 },
  fixed: { flexShrink: 0 },
  chip: { minInlineSize: 0, flexShrink: 1 },
  sheetBox: { position: 'relative', display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, inlineSize: '100%' },
  stage: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, inlineSize: '100%' },
})

/**
 * Opens the canvas once for each `slides` or `page` call being written, as soon as its HTML starts (by then its app id
 * is known). Closing it keeps it closed for that call; finished calls (an old chat) never open it, except the app the
 * address asks for with `?app=<id>` (from the Artifacts page), opened once when the chat has it.
 */
export function CanvasAutoOpen() {
  const { state, actions } = usePreviewPanel()
  const { canvas, sessionId } = usePanelConversation()
  const opened = useRef(new Set<string>())
  // `?app=`: `undefined` until read, `null` once opened (or not asked).
  const asked = useRef<string | null | undefined>(undefined)
  const looked = useRef(false)
  // The panel resets itself for a new chat in a parent's effect, which runs after ours: act from the next render.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  // One tab for each app: once the chat's calls know an app that was open by its id alone, the call group takes over.
  useEffect(() => {
    for (const view of state.views) {
      if (!view.key.startsWith(`${PREFIX}${APP_PART}`)) continue
      const id = view.key.slice(PREFIX.length + APP_PART.length)
      const group = canvas?.find((g) => g.appId === id)
      if (group) actions.swapView(view.key, canvasViewKey(group.key), group.title)
    }
  }, [state.views, canvas, actions])
  useEffect(() => {
    if (!mounted) return
    if (asked.current === undefined) asked.current = new URLSearchParams(window.location.search).get('app')
    const wanted = asked.current === null ? undefined : canvas?.find((group) => group.appId === asked.current)
    if (wanted) {
      asked.current = null
      actions.openView(canvasViewKey(wanted.key), wanted.title)
    } else if (asked.current !== null && !looked.current && sessionId !== undefined) {
      // The chat's calls do not know it (a document made by hand): the apps list does.
      looked.current = true
      const id = asked.current
      api.listSessionApps(sessionId).then((list) => {
        const app = list.data.find((a) => a.app_id === id)
        if (app && asked.current === id) {
          asked.current = null
          actions.openView(appViewKey(id), displayTitle(app.kind, app.title, app.html))
        }
      }, () => { looked.current = false })
    }
    for (const group of canvas ?? []) {
      const call = group.live
      if (!call || call.html === '' || group.kind === 'app' || opened.current.has(call.callId)) continue
      opened.current.add(call.callId)
      actions.openView(canvasViewKey(group.key), group.title)
    }
  }, [mounted, canvas, sessionId, actions])
  return null
}

/** The stored current version of an app (the agent's last call or a person's edit), with how many calls the chat had when it was read. */
interface Stored { app: SessionApp; calls: number }

const SAVE_ERRORS: Record<string, string> = {
  app_changed: 'This changed while you were editing. Your text is still here; Cancel to see the new version.',
  app_too_large: 'This is too large to save.',
  app_not_found: 'This app is no longer in the chat.',
}

export function CanvasView({ viewKey }: { viewKey: string }) {
  const { canvas, send, sessionId, isWorking = false } = usePanelConversation()
  const rest = viewKey.slice(PREFIX.length)
  const direct = rest.startsWith(APP_PART) ? rest.slice(APP_PART.length) : undefined
  const found = direct === undefined ? canvasGroupOf(canvas ?? [], rest) : (canvas ?? []).find((g) => g.appId === direct)
  const appId = direct ?? found?.appId
  const calls = (found?.versions.length ?? 0) + (found?.saves?.length ?? 0)
  // The current version from the API: read when the canvas opens, when a call adds a version, and after a save.
  const [stored, setStored] = useState<Stored | null>(null)
  const reload = useCallback(async () => {
    if (sessionId === undefined || appId === undefined) return
    try {
      const list = await api.listSessionApps(sessionId)
      const app = list.data.find((a) => a.app_id === appId)
      if (app) { dropCanvasSeed(appId); setStored({ app, calls }) }
    } catch {
      // The versions from the chat still show; editing waits for a read that works.
    }
  }, [sessionId, appId, calls])
  useEffect(() => { void reload() }, [reload])
  // The latest stored copy, for a save that starts before the page has drawn the one before it.
  const storedRef = useRef(stored)
  storedRef.current = stored
  const callsRef = useRef(calls)
  callsRef.current = calls
  // Until the first read answers, what this tab last showed for the app.
  const seed = stored === null ? canvasSeed(appId) : null
  const known = stored?.app ?? seed
  const group: CanvasGroup | undefined = found ?? (direct !== undefined && known !== null ? { key: rest, appId: direct, title: displayTitle(known.kind, known.title, known.html), kind: known.kind, versions: [] } : undefined)
  // Publishing: the sites already online (from every app) and the Vault say which hosts can be offered.
  const [publishing, setPublishing] = useState(false)
  const [sites, setSites] = useState<PublishedSite[]>([])
  const [vault, setVault] = useState<VaultSecretList | null>(null)
  const [destinations, setDestinations] = useState<PublishDestinationList | null>(null)
  const loadHosts = useCallback(() => {
    api.listPublished().then((r) => setSites(r.data), () => undefined)
    api.listVaultSecrets().then(setVault, () => setVault(null))
    api.publishDestinations().then(setDestinations, () => setDestinations(null))
  }, [])
  useEffect(loadHosts, [loadHosts])
  const site = sites.filter((s) => s.app_id === appId).sort((a, b) => b.updated_at - a.updated_at)[0]
  // Editing: what the frame shows is fixed when Edit is pressed, so a version arriving meanwhile cannot replace the text.
  const [editing, setEditing] = useState<{ app: SessionApp; source: string } | null>(null)
  const [collect, setCollect] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(0)
  // A version picked by hand; null follows the newest.
  const [chosen, setChosen] = useState<string | null>(null)
  const liveId = group?.live?.callId
  useEffect(() => {
    if (liveId !== undefined) setChosen(null)
  }, [liveId])
  const stage = useRef<HTMLDivElement>(null)
  const sheetControl = useRef<SheetControl | null>(null)
  const [mode, setMode] = useState<'preview' | 'code'>('preview')
  const [replay, setReplay] = useState(0)
  const [device, setDevice] = useStoredChoice<(typeof DEVICE_IDS)[number]>('canvas-device', 'desktop', DEVICE_IDS)
  const [saveMark, setSaveMark] = useState('')
  // Which cells are being filled, for the header.
  const [filling, setFilling] = useState<string | null>(null)
  const [sheetView, setSheetView] = useState<SheetView>('sheet')
  const [chartCount, setChartCount] = useState(0)
  const [notices, setNotices] = useState<string[]>([])
  // The rows of the file behind a sheet that shows only its first ones.
  const [fileRows, setFileRows] = useState<number | null>(null)
  const sheetAppId = found?.kind === 'sheet' || direct !== undefined ? appId : undefined
  useEffect(() => {
    if (sessionId === undefined || sheetAppId === undefined) return
    const abort = new AbortController()
    api.sheetData(sessionId, sheetAppId, abort.signal).then((r) => setFileRows(r?.data?.rows ?? null)).catch(() => undefined)
    return () => abort.abort()
  }, [sessionId, sheetAppId])
  const picker = useRef<HTMLInputElement>(null)
  const setSheetMark = useCallback((status: SheetStatus | null) => setSaveMark(status === null ? '' : SHEET_STATUS_WORDS[status]), [])
  // Presenting: the deck gets the keyboard.
  useEffect(() => {
    const focus = () => {
      if (document.fullscreenElement) stage.current?.querySelector('iframe')?.focus()
    }
    document.addEventListener('fullscreenchange', focus)
    return () => document.removeEventListener('fullscreenchange', focus)
  }, [])

  // A person's edit is the newest version unless a call is being written or arrived after it (`stored` is then out of date).
  const current = stored !== null && stored.calls === calls ? stored.app : null
  // The stored copy is its own version only when a person changed it: the agent's last call already is that text.
  // After a save, the copy read before it stays on screen until the new one arrives.
  const latest = current ?? seed ?? (found?.savedLast === true ? stored?.app ?? null : null)
  const edit = latest !== null && (latest.edited === true || found === undefined) && group?.live === undefined && !sameDoc(latest.html, group?.versions.at(-1)?.html, group?.kind) ? { callId: EDIT_ID, html: latest.html } : undefined
  const versions = group ? [...group.versions, ...(edit ? [edit] : []), ...(group.live ? [group.live] : [])] : []
  const shown = versions.find((v) => v.callId === chosen) ?? versions.at(-1)
  // An app asked for by id is unknown until the stored copy has been read.
  if (!group || !shown) return stored === null && (direct !== undefined || found?.saves !== undefined) ? <AppBuilding title="your canvas" /> : <EmptyState title="Nothing to show" headingLevel={2} />
  const live = shown === group.live
  const newest = shown === versions.at(-1)
  const isDoc = group.kind === 'doc'
  const isSheet = group.kind === 'sheet'
  /** A document or spreadsheet is edited in place and saves itself: no frame, source view, Edit or Present. */
  const isDeck = group.kind === 'deck'
  const isText = isDoc || isSheet || isDeck
  const canEdit = current !== null && newest && !live && send !== undefined && shown.html !== ''
  const saveText = async (text: string): Promise<DocSaveResult> => {
    // The API refuses empty text: a cleared document saves as one empty paragraph.
    const html = text.trim() === '' ? (isSheet ? blankSheetJson() : isDeck ? blankDeck() : blankDoc()) : text
    const base = storedRef.current
    if (sessionId === undefined || appId === undefined || base === null) return { ok: false, message: 'Could not save.' }
    try {
      const next = await api.saveSessionApp(sessionId, appId, html, base.app.updated_at)
      const saved = { app: { ...next, edited: true }, calls: callsRef.current }
      storedRef.current = saved
      setStored(saved)
      return { ok: true }
    } catch (e) {
      if (e instanceof ApiError && e.code === 'app_changed') {
        try {
          const latest = (await api.listSessionApps(sessionId)).data.find((a) => a.app_id === appId)
          if (latest) { const fresh = { app: latest, calls: callsRef.current }; storedRef.current = fresh; setStored(fresh); return { ok: false, message: 'This changed elsewhere; showing the newest text.', latest: latest.html } }
        } catch { /* falls through to the message below */ }
      }
      return { ok: false, message: e instanceof ApiError ? (SAVE_ERRORS[e.code] ?? e.message) : 'Could not save.' }
    }
  }

  const startEdit = () => {
    if (!current) return
    setError(null)
    setEditing({ app: current, source: editableSource(current.html) })
  }
  const stopEdit = () => { setEditing(null); setError(null); setSaving(false) }
  const onChanges = async (changes: TextEdit[] | null) => {
    if (!editing || sessionId === undefined || appId === undefined) return
    if (changes === null) { setSaving(false); setError('Some text was removed or split, so it cannot be saved. Cancel and edit again without deleting whole lines.'); return }
    if (changes.length === 0) return stopEdit()
    try {
      const next = await api.saveSessionApp(sessionId, appId, applyTextEdits(editing.app.html, changes), editing.app.updated_at)
      setStored({ app: next, calls })
      setChosen(null)
      stopEdit()
      setSaved((n) => n + 1)
      void reload()
    } catch (e) {
      setSaving(false)
      setError(e instanceof ApiError ? (SAVE_ERRORS[e.code] ?? e.message) : 'Could not save.')
    }
  }
  const app = { title: group.title, html: shown.html, kind: group.kind }
  // The sheet as it is now in the editor (computed values included), else as stored.
  const downloadSheet = async (format: 'xlsx' | 'csv') => {
    const parsed = parseWorkbook(shown.html)
    const control = sheetControl.current
    const workbook = control?.workbook() ?? (parsed.ok ? parsed.workbook : null)
    if (workbook === null) { setError('This spreadsheet cannot be read, so it cannot be downloaded.'); return }
    const values = control?.values()
    const bytes = format === 'csv' ? workbookToCsv(workbook, values) : (await import('@/chat/sheet-xlsx')).workbookToXlsx(workbook, values)
    saveBytes(sheetFileName(group.title, format), await bytes, format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  }
  const at = versions.indexOf(shown)
  const pickFile = (accept: string) => {
    const input = picker.current
    if (input === null) return
    input.accept = accept
    input.value = ''
    input.click()
  }
  const importPicked = async (file: File | undefined) => {
    if (file === undefined) return
    setError(null)
    setNotices([])
    try {
      const res = await fetch(`/api/agentry/agents/sheet/parse?${new URLSearchParams({ name: file.name }).toString()}`, {
        method: 'POST',
        headers: { [CSRF_HEADER]: csrfToken(), 'content-type': 'application/octet-stream' },
        body: await file.arrayBuffer(),
        credentials: 'same-origin',
      })
      const data = await res.json().catch(() => ({})) as { workbook?: import('@/chat/sheet').Workbook; notices?: string[]; full?: { name: string; rows: number; csv: string }; error?: string }
      if (!res.ok || !data.workbook) throw new Error(data.error || 'Could not open this file.')
      if (data.full !== undefined) {
        if (sessionId === null || sessionId === undefined || appId === null || appId === undefined) throw new Error('This file is too large to open here.')
        await api.saveSheetData(sessionId, appId, data.full)
        setFileRows(data.full.rows)
      }
      setNotices(data.notices ?? [])
      setSheetView('sheet')
      sheetControl.current?.replaceWorkbook(data.workbook)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open this file.')
    }
  }
  const goTo = (i: number) => { const v = versions[i]; if (v) setChosen(v === versions.at(-1) ? null : v.callId) }
  const width = group.kind === 'page' ? DEVICES[device] : null
  const options = versions.map((v, i) => ({ value: v.callId, label: `v${String(i + 1)}${v.callId === EDIT_ID && group.versions.length > 0 ? ' edited' : ''}` }))

  return (
    <FullscreenFrame
      fill
      stretch
      keepsBar
      title={group.title}
      header={(present) => (
        <HStack gap={2} vAlign="center" wrap="nowrap" xstyle={styles.header}>
          <Text weight="medium" maxLines={1} xstyle={styles.title}>{group.title}</Text>
          {isSheet && fileRows !== null && (() => {
            const parsed = parseWorkbook(shown.html)
            return parsed.ok ? <Text type="supporting" color="secondary" maxLines={1}>{shownOf(parsed.workbook, fileRows)}</Text> : null
          })()}
          {versions.length > 1 && (
            <Selector label="Version" isLabelHidden size="sm" width={80} options={options} value={shown.callId} onChange={(v) => setChosen(v === versions.at(-1)!.callId ? null : v)} />
          )}
          {isSheet && !live && (chartCount > 0 || sheetView === 'charts') && (
            <HStack gap={0} role="group" aria-label="Sheet view">
              <IconButton label="Sheet" tooltip="Sheet" size="sm" variant={sheetView === 'sheet' ? 'secondary' : 'ghost'} aria-pressed={sheetView === 'sheet'} icon={<Icon icon={TableCellsIcon} size="sm" />} onClick={() => setSheetView('sheet')} />
              <IconButton label="Charts" tooltip="Charts" size="sm" variant={sheetView === 'charts' ? 'secondary' : 'ghost'} aria-pressed={sheetView === 'charts'} icon={<Icon icon={ChartBarIcon} size="sm" />} onClick={() => setSheetView('charts')} />
            </HStack>
          )}
          {editing ? (
            <>
              <Button label="Save" size="sm" isDisabled={saving} onClick={() => { setError(null); setSaving(true); setCollect((n) => n + 1) }} />
              <Button label="Cancel" size="sm" variant="secondary" isDisabled={saving} onClick={stopEdit} />
            </>
          ) : (
            <>
              {!isText && <IconButton label="Edit" tooltip="Edit" icon={<Icon icon={PencilIcon} size="sm" />} size="sm" variant="ghost" isDisabled={!canEdit} onClick={startEdit} />}
              {(!isText || isDeck) && <IconButton label="Present" tooltip="Present" size="sm" variant="ghost" icon={<Icon icon={PresentationChartBarIcon} size="sm" />} isDisabled={shown.html === ''} onClick={present} />}
              {isSheet && (
                <>
                  <IconButton label="Add chart" tooltip="Add chart" size="sm" variant="ghost" icon={<Icon icon={ChartPieIcon} size="sm" />} isDisabled={live || !canEdit} onClick={() => sheetControl.current?.openAddChart()} />
                  <DropdownMenu
                    alignment="end"
                    renderTrigger={(trigger) => (
                      <IconButton {...trigger} label="Import" tooltip="Import" size="sm" variant="ghost" icon={<Icon icon={ArrowUpTrayIcon} size="sm" />} isDisabled={live || !canEdit} />
                    )}
                    items={[
                      { label: 'Excel (.xlsx)', onClick: () => pickFile('.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') },
                      { label: 'CSV (.csv)', onClick: () => pickFile('.csv,text/csv') },
                    ]}
                  />
                </>
              )}
              {isSheet ? (
                <DropdownMenu
                  alignment="end"
                  renderTrigger={(trigger) => (
                    <IconButton {...trigger} label="Download" tooltip="Download" size="sm" variant="ghost" icon={<Icon icon={ArrowDownTrayIcon} size="sm" />} isDisabled={live} />
                  )}
                  items={[
                    { label: 'Excel (.xlsx)', onClick: () => void downloadSheet('xlsx') },
                    { label: 'CSV (.csv)', onClick: () => void downloadSheet('csv') },
                  ]}
                />
              ) : isDoc ? (
                <DropdownMenu
                  alignment="end"
                  renderTrigger={(trigger) => (
                    <IconButton {...trigger} label="Download" tooltip="Download" size="sm" variant="ghost" icon={<Icon icon={ArrowDownTrayIcon} size="sm" />} isDisabled={live} />
                  )}
                  items={[
                    { label: 'Markdown (.md)', onClick: () => downloadDoc(app, 'md') },
                    { label: 'HTML (.html)', onClick: () => downloadDoc(app, 'html') },
                  ]}
                />
              ) : (
                <IconButton label="Download" tooltip="Download" size="sm" variant="ghost" icon={<Icon icon={ArrowDownTrayIcon} size="sm" />} isDisabled={live} onClick={() => downloadApp(app)} />
              )}
              {site !== undefined && (
                <HStack gap={0} vAlign="center" xstyle={styles.chip}>
                  <IconButton label="Open live site" tooltip={`Live: ${site.url.replace(/^https?:\/\//u, '')}`} size="sm" variant="ghost" icon={<Icon icon={ArrowTopRightOnSquareIcon} size="sm" />} href={site.url} target="_blank" rel="noopener noreferrer" />
                  <CopyButton text={site.url} label="Copy link" />
                </HStack>
              )}
              {!isSheet && <Button label={site === undefined ? 'Publish' : 'Update'} size="sm" isDisabled={live || shown.html === '' || sessionId === undefined || appId === undefined} onClick={() => { loadHosts(); setPublishing(true) }} />}
            </>
          )}
          {/* The one sign of work here: what is being written, else whether it is saved. */}
          {filling !== null || live
            ? <Text type="supporting" color="secondary" maxLines={1} xstyle={styles.fixed} data-testid="canvas-writing">{filling !== null ? `Writing ${filling}` : 'Writing…'}</Text>
            : saveMark !== '' && <Text type="supporting" color="secondary" xstyle={styles.fixed} data-testid="canvas-save-mark">{saveMark}</Text>}
        </HStack>
      )}
    >
      {sessionId !== undefined && appId !== undefined && !isSheet && (
        <PublishDialog
          isOpen={publishing}
          onClose={() => setPublishing(false)}
          sessionId={sessionId}
          appId={appId}
          title={group.title}
          html={standaloneHtml(app)}
          vault={vault}
          sites={sites}
          destinations={destinations}
          onPublished={(r) => {
            const now = Math.floor(Date.now() / 1000)
            setSites((prev) => [{ id: r.id, name: r.name, destination: r.destination, url: r.url, files: r.files, size_bytes: r.size_bytes, created_at: now, updated_at: now, session_id: sessionId, app_id: appId, agent_id: null, bot_id: null }, ...prev.filter((x) => x.id !== r.id)])
            setPublishing(false)
          }}
        />
      )}
      {!editing && !isText && (
      <HStack gap={1} vAlign="center" wrap="nowrap" xstyle={styles.toolbar} data-testid="canvas-toolbar">
        {!isText && (
          <HStack gap={0} role="group" aria-label="View">
            <IconButton label="Preview" tooltip="Preview" icon={<Icon icon={EyeIcon} size="sm" />} size="sm" variant={mode === 'preview' ? 'secondary' : 'ghost'} aria-pressed={mode === 'preview'} onClick={() => setMode('preview')} />
            <IconButton label="Code" tooltip="Code" icon={<Icon icon={CodeBracketIcon} size="sm" />} size="sm" variant={mode === 'code' ? 'secondary' : 'ghost'} aria-pressed={mode === 'code'} onClick={() => setMode('code')} />
          </HStack>
        )}
        {!live && shown.html !== '' && (
          <>
            <CopyButton text={shown.html} label="Copy source" />
            <IconButton label="Refresh" tooltip="Refresh" size="sm" variant="ghost" icon={<Icon icon={ArrowPathIcon} size="sm" />} isDisabled={!isText && mode === 'code'} onClick={() => setReplay((n) => n + 1)} />
            {versions.length > 1 && (
              <HStack gap={0} vAlign="center">
                <IconButton label="Previous version" tooltip="Previous version" size="sm" variant="ghost" icon={<Icon icon={ChevronLeftIcon} size="sm" />} isDisabled={at <= 0} onClick={() => goTo(at - 1)} />
                <Text type="supporting" maxLines={1}>{`${String(at + 1)} of ${String(versions.length)}`}</Text>
                <IconButton label="Next version" tooltip="Next version" size="sm" variant="ghost" icon={<Icon icon={ChevronRightIcon} size="sm" />} isDisabled={at >= versions.length - 1} onClick={() => goTo(at + 1)} />
              </HStack>
            )}
            {group.kind === 'page' && mode === 'preview' && (
              <HStack gap={0} role="group" aria-label="Device width">
                {DEVICE_IDS.map((id) => (
                  <IconButton key={id} label={id === 'desktop' ? 'Desktop' : id === 'tablet' ? 'Tablet' : 'Phone'} tooltip={id === 'desktop' ? 'Desktop' : id === 'tablet' ? 'Tablet' : 'Phone'} icon={<Icon icon={id === 'desktop' ? ComputerDesktopIcon : id === 'tablet' ? DeviceTabletIcon : DevicePhoneMobileIcon} size="sm" />} size="sm" variant={id === device ? 'secondary' : 'ghost'} aria-pressed={id === device} onClick={() => setDevice(id)} />
                ))}
              </HStack>
            )}
          </>
        )}
      </HStack>
      )}
      <div ref={stage} data-testid="canvas-stage" {...stylex.props(styles.stage)}>
        {error !== null && <Banner status="error" title={error} />}
        {notices.length > 0 && <Banner status="warning" title={notices.join(' ')} />}
        {isSheet && <input ref={picker} type="file" hidden data-testid="sheet-import-input" onChange={(e) => void importPicked(e.target.files?.[0])} />}
        {isSheet ? (
          // The grid stays while the agent writes: what is new is filled into it.
          <div {...stylex.props(styles.sheetBox)}>
          {/* Until the first cell is written the sheet says it is being made; between saves, only a thin line. */}
          {filling === null && (isWorking || live) && (
            <WorkingVeil kind={cellsWritten(shown.html).length === 0 ? 'veil' : 'line'} phrases={SHEET_PHRASES} />
          )}
          <SheetEditor key={`${appId ?? group.key}:${chosen ?? 'newest'}:${String(replay)}`} html={(live ? (group.savedLast === true ? known?.html : group.versions.at(-1)?.html) ?? known?.html : shown.html) || blankSheetJson()} {...(live ? { liveHtml: shown.html } : {})} editable={current !== null && newest && !live} onSave={saveText} controlRef={sheetControl} onStatus={setSheetMark} view={sheetView} onView={setSheetView} onChartCount={setChartCount} onFilling={setFilling} />
          </div>
        ) : isDoc ? (
          shown.html === '' ? <AppBuilding title={group.title} /> : (
            <DocEditor key={`${group.key}:${chosen ?? 'newest'}:${String(replay)}`} html={shown.html} live={live} editable={current !== null && newest} onSave={saveText} onStatus={setSaveMark} />
          )
        ) : isDeck ? (
          shown.html === '' ? <AppBuilding title={group.title} /> : current !== null && newest && !live ? (
            <DeckEditor key={`${group.key}:${String(replay)}`} html={current.html} onSave={saveText} onStatus={setSaveMark} />
          ) : (
            <AppFrame key={`${shown.callId}:${String(replay)}`} title={group.title} html={shown.html} kind="deck" fill />
          )
        ) : mode === 'code' && !editing ? (
          <div data-testid="canvas-code" {...stylex.props(styles.code)}><CodeBlock text={shown.html} path="source.html" wrap /></div>
        ) : editing ? (
          <AppFrame key={`edit:${String(saved)}`} title={group.title} html={editing.source} kind={group.kind} fill edit collect={collect} onChanges={(c) => void onChanges(c)} />
        ) : shown.html === '' ? <AppBuilding title={group.title} /> : (
          <VStack hAlign="stretch" width="100%" maxWidth={width ?? undefined} xstyle={styles.box} data-testid="canvas-frame-box" data-device={width === null ? 'desktop' : device} data-width={width ?? ''}>
            <AppFrame key={`${shown.callId}:${String(replay)}`} title={group.title} html={shown.html} kind={group.kind} live={live} fill />
          </VStack>
        )}
      </div>
    </FullscreenFrame>
  )
}
