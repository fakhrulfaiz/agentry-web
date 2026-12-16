'use client'

/** The state of one workflow being edited: the document with undo, its autosave, and its runs. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { WorkflowDetail, WorkflowRun, WorkflowRunDetail } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { createSaver, type Saver, type SaveState, type WorkflowDoc } from '@/workflows/saver'

export const explain = (error: unknown, fallback: string): string => {
  if (isSignedOut(error)) goToLogin()
  return error instanceof ApiError ? error.message : fallback
}

const HISTORY = 100
/** Edits of the same field closer together than this are one undo step. */
const MERGE_MS = 1000

export function useWorkflow(id: string) {
  const [detail, setDetail] = useState<WorkflowDetail | null>(null)
  const [doc, setDoc] = useState<WorkflowDoc | null>(null)
  const [save, setSave] = useState<{ state: SaveState; message?: string }>({ state: 'saved' })
  const [error, setError] = useState<string | null>(null)
  const saver = useRef<Saver | null>(null)
  const current = useRef<WorkflowDoc | null>(null)
  const history = useRef<{ past: WorkflowDoc[]; future: WorkflowDoc[]; key?: string; at: number }>({ past: [], future: [], at: 0 })

  const show = (next: WorkflowDoc) => {
    current.current = next
    setDoc(next)
  }

  const adopt = useCallback((next: WorkflowDetail) => {
    const { workflow } = next
    history.current = { past: [], future: [], at: 0 }
    saver.current = createSaver({
      revision: workflow.revision,
      save: async (value, baseRevision) => {
        const saved = await api.saveWorkflow(id, { ...value, baseRevision, publish: false })
        setDetail((before) => before && { ...before, workflow: { ...before.workflow, ...(saved.published === undefined ? {} : { published: saved.published }), ...(saved.changed === undefined ? {} : { changed: saved.changed }) } })
        // When a schedule fires next, and a webhook's address, are the API's; read them again.
        if (value.graph.nodes.some((node) => node.kind === 'trigger')) {
          api.getWorkflow(id).then(({ triggers }) => setDetail((before) => before && { ...before, triggers })).catch(() => {})
        }
        return saved.revision
      },
      onState: (state, message) => setSave({ state, ...(message === undefined ? {} : { message }) }),
    })
    setDetail(next)
    show({ title: workflow.title, graph: workflow.graph })
    setSave({ state: 'saved' })
  }, [id])

  const load = useCallback(async () => {
    try {
      adopt(await api.getWorkflow(id))
      setError(null)
    } catch (e) {
      setError(explain(e, 'Could not load the workflow.'))
    }
  }, [id, adopt])

  useEffect(() => {
    void load()
    // Leaving the page sends what is still waiting.
    return () => void saver.current?.flush()
  }, [load])

  const change = useCallback((patch: Partial<WorkflowDoc>, key?: string) => {
    const before = current.current
    if (!before) return
    const h = history.current
    const now = Date.now()
    if (!(key !== undefined && key === h.key && now - h.at < MERGE_MS)) h.past = [...h.past.slice(-HISTORY), before]
    Object.assign(h, { future: [], key, at: now })
    const next = { ...before, ...patch }
    show(next)
    saver.current?.change(next)
  }, [])

  const step = useCallback((from: 'past' | 'future') => {
    const h = history.current
    const value = h[from].at(-1)
    if (!value || !current.current) return
    h[from] = h[from].slice(0, -1)
    h[from === 'past' ? 'future' : 'past'].push(current.current)
    h.key = undefined
    show(value)
    saver.current?.change(value)
  }, [])

  return {
    detail, doc, save, error, load, adopt, change,
    setTriggers: useCallback((triggers: WorkflowDetail['triggers']) => setDetail((before) => before && { ...before, triggers }), []),
    undo: useCallback(() => step('past'), [step]),
    redo: useCallback(() => step('future'), [step]),
    canUndo: history.current.past.length > 0,
    canRedo: history.current.future.length > 0,
    flush: useCallback(async () => (await saver.current?.flush()) ?? true, []),
  }
}

const ACTIVE = ['running', 'approval', 'stopping']
const POLL_MS = 2000

/** The runs of a workflow; the chosen one is read again every 2 s while it is going and the tab is visible. */
export function useWorkflowRuns(id: string) {
  const [runs, setRuns] = useState<WorkflowRun[] | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [detail, setDetail] = useState<WorkflowRunDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const list = (await api.listWorkflowRuns(id)).data
      setRuns(list)
      const runId = chosen ?? list[0]?.id
      if (runId) setDetail(await api.getWorkflowRun(id, runId))
      setError(null)
    } catch (e) {
      setError(explain(e, 'Could not load the runs.'))
    }
  }, [id, chosen])

  useEffect(() => void refresh(), [refresh])

  const active = detail !== null && ACTIVE.includes(detail.run.status)
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, POLL_MS)
    return () => clearInterval(timer)
  }, [active, refresh])

  /** Runs one action and reads the runs again; a refusal shows as `error`. */
  const act = useCallback(async (action: () => Promise<unknown>, fallback: string) => {
    try {
      await action()
      await refresh()
    } catch (e) {
      setError(explain(e, fallback))
    }
  }, [refresh])

  return { runs, detail, active, error, refresh, act, choose: setChosen, setDetail }
}
