'use client'

/**
 * Install and Sign in for an agent on this computer (desktop app only): one button that says what it does, then what is
 * going on, with the sign-in page's code when the agent asks for one. `onReady` runs once it can be used.
 */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useCallback, useEffect, useRef, useState } from 'react'
import { memoize } from '@/api/memo'
import { AGENTS_CHANGED } from '@/coding/use-harnesses'
import { desktopCall, useInDesktopApp } from './choose-folder'

export interface HostAgentState { installed: boolean; signIn: 'here' | 'terminal'; doing?: 'installing' | 'updating' | 'signing-in'; link?: boolean; wantsCode?: boolean; problem?: string }
type Action = 'state' | 'install' | 'versions' | 'update' | 'sign-in' | 'open-link' | 'code' | 'cancel'

/** Sent when an agent on this computer was installed or signed in: lists of agents read again. */
export const HOST_AGENTS_CHANGED = AGENTS_CHANGED

const DOING = { installing: 'Installing', updating: 'Updating', 'signing-in': 'Signing in to' }

const ask = <T,>(action: Action, id = '', value?: string) => desktopCall<T>('agent', { action, id, value })

/** An agent's version here; `latest` only when there is a newer one, `canUpdate` when the app can bring it there. */
export interface HostAgentVersion { version: string; latest?: string; canUpdate?: boolean }

const versionsMemo = memoize(async () => (await ask<Record<string, HostAgentVersion>>('versions')) ?? {}, 10 * 60_000)

/** The versions of the agents on this computer, read again after a change; empty outside the app and with an older one. */
export function useHostAgentVersions(enabled = true): Record<string, HostAgentVersion> {
  const isOn = useInDesktopApp() && enabled
  const [versions, setVersions] = useState<Record<string, HostAgentVersion>>({})
  useEffect(() => {
    if (!isOn) return
    let live = true
    const read = () => void versionsMemo.get().then((all) => { if (live) setVersions('error' in all ? {} : all) }, () => undefined)
    const again = () => { versionsMemo.clear(); read() }
    read()
    window.addEventListener(HOST_AGENTS_CHANGED, again)
    return () => { live = false; window.removeEventListener(HOST_AGENTS_CHANGED, again) }
  }, [isOn])
  return versions
}

/** What the app is doing with one agent, read while it is at work; `null` outside the app or for an agent it cannot set up. */
export function useHostAgent(id: string | undefined, onReady?: () => void) {
  const inApp = useInDesktopApp()
  const [state, setState] = useState<HostAgentState | null>(null)
  const ready = useRef(onReady)
  ready.current = onReady
  const busy = state?.doing !== undefined
  const read = useCallback(async () => {
    if (!inApp || id === undefined) return
    const all = await ask<Record<string, HostAgentState>>('state')
    const next = all?.[id] ?? null
    setState((before) => {
      if (before?.doing !== undefined && next?.doing === undefined && next?.problem === undefined) {
        ready.current?.()
        window.dispatchEvent(new Event(HOST_AGENTS_CHANGED))
      }
      return next
    })
  }, [inApp, id])
  useEffect(() => { void read() }, [read])
  useEffect(() => {
    if (!busy) return
    const timer = setInterval(() => void read(), 800)
    return () => clearInterval(timer)
  }, [busy, read])
  const act = async (action: Action, value?: string) => {
    const answer = await ask<{ ok?: true; error?: string; message?: string }>(action, id, value)
    await read()
    if (answer?.message !== undefined) setState((now) => (now === null ? now : { ...now, problem: answer.message! }))
    return answer
  }
  return { state, act }
}

export function HostAgentSetup({ id, name, isReady, version, onReady }: { id: string; name: string; /** It can be used already. */ isReady: boolean; version?: HostAgentVersion | undefined; onReady?(): void }) {
  const { state, act } = useHostAgent(id, onReady)
  const [code, setCode] = useState('')
  if (state === null) return null
  if (state.doing === undefined) {
    if (isReady && state.installed) {
      if (version?.canUpdate !== true && state.problem === undefined) return null
      return (
        <VStack gap={1} hAlign="end">
          {version?.canUpdate === true && <Button label="Update" aria-label={`Update ${name}`} size="sm" variant="secondary" onClick={() => void act('update')} />}
          {state.problem !== undefined && <Text type="supporting" role="alert">{state.problem}</Text>}
        </VStack>
      )
    }
    return (
      <VStack gap={1} hAlign="end">
        <Button label={state.installed ? 'Sign in' : 'Install'} aria-label={`${state.installed ? 'Sign in to' : 'Install'} ${name}`} size="sm" variant="primary" onClick={() => void act(state.installed ? 'sign-in' : 'install')} />
        {state.problem !== undefined && <Text type="supporting" role="alert">{state.problem}</Text>}
      </VStack>
    )
  }
  return (
    <HStack gap={2} vAlign="center" wrap="wrap" hAlign="end">
      <Spinner size="sm" aria-label={`${DOING[state.doing]} ${name}`} />
      <Text type="supporting">{state.doing === 'signing-in' ? 'Waiting for you to sign in' : DOING[state.doing]}</Text>
      {state.wantsCode === true && (
        <>
          <TextInput label="Code from the sign-in page" isLabelHidden size="sm" placeholder="Code, if shown" value={code} onChange={setCode} />
          <Button label="Use code" size="sm" variant="secondary" isDisabled={code.trim() === ''} onClick={() => void act('code', code).then((answer) => { if (answer?.ok) setCode('') })} />
        </>
      )}
      {state.link === true && <Button label="Open the page again" size="sm" variant="ghost" onClick={() => void act('open-link')} />}
      {state.doing === 'signing-in' && <Button label="Cancel" size="sm" variant="ghost" onClick={() => void act('cancel')} />}
    </HStack>
  )
}
