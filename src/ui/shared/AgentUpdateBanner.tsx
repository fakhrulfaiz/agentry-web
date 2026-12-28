'use client'

/** A dismissible line above the composer: a newer version of the agent that answers is out, with Update. "Not now" is remembered for that version in this browser. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Spinner } from '@astryxdesign/core/Spinner'
import { useEffect, useState } from 'react'
import { codingTools, type ServerProgram } from '@/coding/tools'
import { HOST_AGENTS_CHANGED, useHostAgent, useHostAgentVersions } from './HostAgentSetup'

const POLL_MS = 2000
const keyOf = (id: string) => `agentry_update_later:${id}`
const later = (id: string): string | null => { try { return localStorage.getItem(keyOf(id)) } catch { return null } }

/** `isHere`: it runs on the person's computer; `program`: the one the server keeps. Neither: nothing to update from here. */
export function AgentUpdateBanner({ id, name, isHere, program }: { id: string; name: string; isHere: boolean; program?: ServerProgram | undefined }) {
  const { state, act } = useHostAgent(isHere ? id : undefined)
  const own = useHostAgentVersions(isHere)[id]
  const [server, setServer] = useState<{ id: string; program: ServerProgram } | null>(null)
  const [failed, setFailed] = useState(false)
  const [putOff, setPutOff] = useState<string | null>(null)
  const now = server?.id === id ? server.program : program
  const isUpdating = isHere ? state?.doing === 'updating' : now?.updating === true
  const latest = isHere ? (own?.canUpdate === true ? own.latest : undefined) : now?.can_install === true ? now.latest : undefined
  const problem = isHere ? state?.problem : failed ? `Could not update ${name}. Try again.` : now?.error

  const isPolling = !isHere && isUpdating
  useEffect(() => {
    if (!isPolling) return
    let live = true
    const timer = window.setInterval(() => void codingTools.list().then(({ data }) => {
      const next = data.find((tool) => tool.id === id)?.server_program
      if (!live || next === undefined) return
      setServer({ id, program: next })
      if (next.updating !== true) window.dispatchEvent(new Event(HOST_AGENTS_CHANGED))
    }, () => undefined), POLL_MS)
    return () => { live = false; window.clearInterval(timer) }
  }, [isPolling, id])

  if (latest === undefined || (!isUpdating && (putOff ?? later(id)) === latest)) return null
  const update = () => {
    if (isHere) return void act('update')
    setFailed(false)
    codingTools.install(id).then((tool) => { if (tool.server_program !== undefined) setServer({ id, program: tool.server_program }) }, () => setFailed(true))
  }
  return (
    <Banner
      status={problem === undefined ? 'info' : 'warning'}
      container="card"
      isDismissable={!isUpdating}
      onDismiss={() => { setPutOff(latest); try { localStorage.setItem(keyOf(id), latest) } catch { /* only for now */ } }}
      title={isUpdating ? `Updating ${name}` : problem ?? `${name} ${latest} is out`}
      endContent={isUpdating ? <Spinner size="sm" aria-label={`Updating ${name}`} /> : <HStack gap={1}><Button label="Update" aria-label={`Update ${name}`} size="sm" variant="secondary" onClick={update} /></HStack>}
    />
  )
}
