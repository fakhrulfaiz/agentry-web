'use client'

/**
 * The canvas: a website or slides beside the chat, shown while the model writes them (`CanvasView`, a tab of the
 * preview panel) and opened by itself for a call being written (`CanvasAutoOpen`). Reads the chat's `canvas` groups.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { Link } from '@astryxdesign/core/Link'
import { ArrowDownTrayIcon, PresentationChartBarIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, api } from '@/api/client'
import type { PublishDestinationList, PublishedSite, SessionApp, VaultSecretList } from '@/api/types'
import { standaloneHtml } from '@/chat/deck'
import { applyTextEdits, editableSource, type TextEdit } from '@/chat/app-edit'
import { canvasGroupOf } from '@/chat/canvas'
import { usePanelConversation } from '@/chat/panel-data'
import { usePreviewPanel } from '@/preview/store'
import { AppBuilding, downloadApp } from '@/ui/chat/AppCard'
import { PublishDialog } from '@/ui/published/PublishDialog'
import { AppFrame } from '@/ui/shared/AppFrame'
import { CopyButton } from '@/ui/shared/CopyButton'
import { FullscreenFrame } from '@/ui/shared/FullscreenFrame'

const PREFIX = 'canvas:'
/** The id of the version a person's edit makes (a call id is never this). */
const EDIT_ID = 'edit'
export const canvasViewKey = (groupKey: string): string => `${PREFIX}${groupKey}`
export const isCanvasViewKey = (key: string): boolean => key.startsWith(PREFIX)

const styles = stylex.create({
  header: { paddingBlockEnd: 8, flexShrink: 0 },
  title: { flexGrow: 1, flexShrink: 1, minInlineSize: 0 },
  chip: { minInlineSize: 0, flexShrink: 1 },
  stage: { display: 'flex', flexDirection: 'column', flexGrow: 1, minBlockSize: 0, inlineSize: '100%' },
})

/**
 * Opens the canvas once for each `slides` or `page` call being written, as soon as its HTML starts (by then its app id
 * is known). Closing it keeps it closed for that call; finished calls (an old chat) never open it, except the app the
 * address asks for with `?app=<id>` (from the Artifacts page), opened once when the chat has it.
 */
export function CanvasAutoOpen() {
  const { actions } = usePreviewPanel()
  const { canvas } = usePanelConversation()
  const opened = useRef(new Set<string>())
  // `?app=`: `undefined` until read, `null` once opened (or not asked).
  const asked = useRef<string | null | undefined>(undefined)
  // The panel resets itself for a new chat in a parent's effect, which runs after ours: act from the next render.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  useEffect(() => {
    if (!mounted) return
    if (asked.current === undefined) asked.current = new URLSearchParams(window.location.search).get('app')
    const wanted = asked.current === null ? undefined : canvas?.find((group) => group.appId === asked.current)
    if (wanted) {
      asked.current = null
      actions.openView(canvasViewKey(wanted.key), wanted.title)
    }
    for (const group of canvas ?? []) {
      const call = group.live
      if (!call || call.html === '' || group.kind === 'app' || opened.current.has(call.callId)) continue
      opened.current.add(call.callId)
      actions.openView(canvasViewKey(group.key), group.title)
    }
  }, [mounted, canvas, actions])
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
  const { canvas, send, sessionId } = usePanelConversation()
  const group = canvasGroupOf(canvas ?? [], viewKey.slice(PREFIX.length))
  const appId = group?.appId
  const calls = group?.versions.length ?? 0
  // The current version from the API: read when the canvas opens, when a call adds a version, and after a save.
  const [stored, setStored] = useState<Stored | null>(null)
  const reload = useCallback(async () => {
    if (sessionId === undefined || appId === undefined) return
    try {
      const list = await api.listSessionApps(sessionId)
      const app = list.data.find((a) => a.app_id === appId)
      if (app) setStored({ app, calls })
    } catch {
      // The versions from the chat still show; editing waits for a read that works.
    }
  }, [sessionId, appId, calls])
  useEffect(() => { void reload() }, [reload])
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
  const edit = current?.edited === true && group?.live === undefined ? { callId: EDIT_ID, html: current.html } : undefined
  const versions = group ? [...group.versions, ...(edit ? [edit] : []), ...(group.live ? [group.live] : [])] : []
  const shown = versions.find((v) => v.callId === chosen) ?? versions.at(-1)
  if (!group || !shown) return <EmptyState title="Nothing to show" headingLevel={2} />
  const live = shown === group.live
  const newest = shown === versions.at(-1)
  const canEdit = current !== null && newest && !live && send !== undefined && shown.html !== ''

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
  const options = versions.map((v, i) => ({ value: v.callId, label: `Version ${String(i + 1)}${v.callId === EDIT_ID ? ' (edited)' : ''}` }))

  return (
    <FullscreenFrame
      fill
      stretch
      header={(present) => (
        <HStack gap={2} vAlign="center" wrap="nowrap" xstyle={styles.header}>
          <Text weight="medium" maxLines={1} xstyle={styles.title}>{group.title}</Text>
          {versions.length > 1 && (
            <Selector label="Version" isLabelHidden size="sm" options={options} value={shown.callId} onChange={(v) => setChosen(v === versions.at(-1)!.callId ? null : v)} />
          )}
          {editing ? (
            <>
              <Button label="Save" size="sm" isDisabled={saving} onClick={() => { setError(null); setSaving(true); setCollect((n) => n + 1) }} />
              <Button label="Cancel" size="sm" variant="secondary" isDisabled={saving} onClick={stopEdit} />
            </>
          ) : (
            <>
              <Button label="Edit" size="sm" variant="secondary" isDisabled={!canEdit} onClick={startEdit} />
              <IconButton label="Present" tooltip="Present" size="sm" variant="ghost" icon={<Icon icon={PresentationChartBarIcon} size="sm" />} isDisabled={shown.html === ''} onClick={present} />
              <IconButton label="Download" tooltip="Download" size="sm" variant="ghost" icon={<Icon icon={ArrowDownTrayIcon} size="sm" />} isDisabled={live} onClick={() => downloadApp(app)} />
              {site !== undefined && (
                <HStack gap={1} vAlign="center" xstyle={styles.chip}>
                  <Text type="supporting" color="secondary">Live</Text>
                  <Link href={site.url} target="_blank" rel="noopener noreferrer"><Text type="supporting" maxLines={1}>{site.url.replace(/^https?:\/\//u, '')}</Text></Link>
                  <Button label="Open" size="sm" variant="ghost" href={site.url} target="_blank" rel="noopener noreferrer" />
                  <CopyButton text={site.url} label="Copy link" />
                </HStack>
              )}
              <Button label={site === undefined ? 'Publish' : 'Update'} size="sm" isDisabled={live || shown.html === '' || sessionId === undefined || appId === undefined} onClick={() => { loadHosts(); setPublishing(true) }} />
            </>
          )}
        </HStack>
      )}
    >
      {sessionId !== undefined && appId !== undefined && (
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
      <div ref={stage} data-testid="canvas-stage" {...stylex.props(styles.stage)}>
        {error !== null && <Banner status="error" title={error} />}
        {editing ? (
          <AppFrame key={`edit:${String(saved)}`} title={group.title} html={editing.source} kind={group.kind} fill edit collect={collect} onChanges={(c) => void onChanges(c)} />
        ) : shown.html === '' ? <AppBuilding title={group.title} /> : <AppFrame key={shown.callId} title={group.title} html={shown.html} kind={group.kind} live={live} fill />}
      </div>
    </FullscreenFrame>
  )
}
