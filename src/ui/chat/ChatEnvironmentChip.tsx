'use client'

/** Small, non-interactive chat header chip: the chat's Project, or the sandbox someone picked with its live state. A chat with neither has none. */
import { Icon } from '@astryxdesign/core/Icon'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Token } from '@astryxdesign/core/Token'
import { FolderIcon } from '@heroicons/react/24/outline'
import { useEffect, useRef, useState } from 'react'
import { api, type ApiError } from '@/api/client'
import type { OAIEnvironmentConfig, OAIProject, SandboxEnvironment } from '@/api/types'
import { environmentChip, sandboxEnvironmentId, type EnvironmentChip } from '@/ui/chat/environment-chip'

/** The chat's environment in words, with its live state. */
export function useEnvironmentChip(environment: OAIEnvironmentConfig | undefined): EnvironmentChip | null {
  const id = sandboxEnvironmentId(environment)
  const [env, setEnv] = useState<SandboxEnvironment | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const currentIdRef = useRef<string | undefined>(id)
  const requestSeqRef = useRef(0)

  useEffect(() => {
    currentIdRef.current = id
    if (!id) {
      setEnv(null)
      setError(null)
      return
    }

    setEnv(null)
    setError(null)
    const refresh = () => {
      const seq = ++requestSeqRef.current
      void api.getSandboxEnvironment(id).then(
        (loaded) => {
          if (currentIdRef.current === id && seq === requestSeqRef.current) {
            setEnv(loaded)
            setError(null)
          }
        },
        (failure: ApiError) => {
          if (currentIdRef.current === id && seq === requestSeqRef.current) {
            setEnv(null)
            setError(failure)
          }
        },
      )
    }
    const onFocus = () => { refresh() }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    refresh()
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      currentIdRef.current = undefined
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [id])

  return environmentChip(environment, env, error)
}

/** What the header names: the Project while the chat works where its Project does, else the sandbox. */
export type ChatPlace = { kind: 'project'; label: string } | ({ kind: 'sandbox' } & EnvironmentChip)

export function useChatPlace(environment: OAIEnvironmentConfig | undefined, projectId?: string | null): ChatPlace | null {
  const chip = useEnvironmentChip(environment)
  const [project, setProject] = useState<OAIProject | null>(null)
  useEffect(() => {
    if (!projectId) { setProject(null); return }
    let live = true
    void Promise.resolve().then(() => api.getProject(projectId)).then((found) => { if (live) setProject(found) }, () => { if (live) setProject(null) })
    return () => { live = false }
  }, [projectId])
  const own = sandboxEnvironmentId(environment)
  if (project !== null && project.id === projectId && (chip === null || own === project.environment?.environment_id)) return { kind: 'project', label: project.name }
  return chip === null ? null : { kind: 'sandbox', ...chip }
}

export function ChatEnvironmentChip({ environment, projectId }: { environment: OAIEnvironmentConfig | undefined; projectId?: string | null }): React.JSX.Element | null {
  const place = useChatPlace(environment, projectId)
  if (place === null) return null
  if (place.kind === 'project') return <Token label={place.label} size="sm" icon={<Icon icon={FolderIcon} size="sm" />} description="Project" {...(projectId ? { href: `/projects/${encodeURIComponent(projectId)}` } : {})} />
  return (
    <Token
      label={place.label}
      size="sm"
      icon={<StatusDot variant={place.variant} label={place.label} tooltip={place.description} />}
      description={place.description}
    />
  )
}
