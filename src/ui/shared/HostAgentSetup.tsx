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
import { desktopCall, useInDesktopApp } from './choose-folder'

export interface HostAgentState { installed: boolean; signIn: 'here' | 'terminal'; doing?: 'installing' | 'signing-in'; link?: boolean; wantsCode?: boolean; problem?: string }
type Action = 'state' | 'install' | 'sign-in' | 'open-link' | 'code' | 'cancel'

/** Sent when an agent on this computer was installed or signed in: lists of agents read again. */
export const HOST_AGENTS_CHANGED = 'agentry:host-agents-changed'

const ask = <T,>(action: Action, id = '', value?: string) => desktopCall<T>('agent', { action, id, value })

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

export function HostAgentSetup({ id, name, isReady, onReady }: { id: string; name: string; /** It can be used already. */ isReady: boolean; onReady?(): void }) {
  const { state, act } = useHostAgent(id, onReady)
  const [code, setCode] = useState('')
  if (state === null) return null
  if (state.doing === undefined) {
    if (isReady && state.installed) return null
    return (
      <VStack gap={1} hAlign="end">
        <Button label={state.installed ? 'Sign in' : 'Install'} aria-label={`${state.installed ? 'Sign in to' : 'Install'} ${name}`} size="sm" variant="primary" onClick={() => void act(state.installed ? 'sign-in' : 'install')} />
        {state.problem !== undefined && <Text type="supporting" role="alert">{state.problem}</Text>}
      </VStack>
    )
  }
  return (
    <HStack gap={2} vAlign="center" wrap="wrap" hAlign="end">
      <Spinner size="sm" aria-label={state.doing === 'installing' ? `Installing ${name}` : `Signing in to ${name}`} />
      <Text type="supporting">{state.doing === 'installing' ? 'Installing' : 'Waiting for you to sign in'}</Text>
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
