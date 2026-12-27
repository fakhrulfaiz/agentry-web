'use client'

/** The address and the code to type into Agentry Link on the other computer; it says when that computer is there. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useRef, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { ComputerCode, OwnComputer, SandboxService } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { CopyButton } from '@/ui/shared/CopyButton'
import { FormDialog } from '@/ui/shared/FormDialog'

const POLL_MS = 3_000

/** Why Agentry Link on another computer cannot use this address, or `null`. */
export function addressProblem(address: string): string | null {
  let url: URL
  try { url = new URL(address) } catch { return 'The sandbox service has no address that another computer can use.' }
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return 'Only the computer that runs the sandbox service can use this address. For another one, give the service an https address (AGENTRY_SANDBOX_PUBLIC_URL).'
  if (url.protocol !== 'https:') return 'Agentry Link needs an https address. Give the sandbox service one (AGENTRY_SANDBOX_PUBLIC_URL).'
  return null
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <HStack gap={2} vAlign="center">
      <StackItem size="fill">
        <VStack gap={0}>
          <Text type="supporting" color="secondary">{label}</Text>
          <Text type="code">{value}</Text>
        </VStack>
      </StackItem>
      <CopyButton text={value} label={`Copy ${label.toLowerCase()}`} />
    </HStack>
  )
}

export function ConnectComputerDialog({ services, known, onClose, onConnected }: {
  services: readonly SandboxService[]
  /** The computers from before it opened. */
  known: readonly OwnComputer[]
  onClose(): void
  onConnected(): void
}) {
  const [serviceId, setServiceId] = useState(() => (services.find((service) => service.is_default) ?? services[0])?.id)
  const [code, setCode] = useState<ComputerCode | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  const [isOver, setOver] = useState(false)
  const [added, setAdded] = useState<string | null>(null)
  const before = useRef(new Set(known.map((computer) => computer.id)))

  useEffect(() => {
    let live = true
    setCode(null)
    setError(null)
    setOver(false)
    api.createComputerCode(serviceId).then((made) => { if (live) setCode(made) }, (err: unknown) => {
      if (isSignedOut(err)) return goToLogin()
      if (live) setError(err instanceof ApiError ? err.message : 'Could not make a code.')
    })
    return () => { live = false }
  }, [serviceId, round])

  useEffect(() => {
    if (code === null || added !== null || isOver) return
    let live = true
    const timer = setInterval(() => {
      if (Date.now() >= code.expires_at * 1000) return setOver(true)
      void api.listOwnComputers().then((list) => {
        const fresh = list.data.find((computer) => !before.current.has(computer.id))
        if (!live || fresh === undefined) return
        setAdded(fresh.name)
        onConnected()
      }, () => undefined)
    }, POLL_MS)
    return () => { live = false; clearInterval(timer) }
  }, [code, added, isOver, onConnected])

  const problem = code === null ? null : addressProblem(code.address)
  return (
    <FormDialog isOpen onClose={onClose} title="Connect a computer" action={{ label: 'Done', onClick: onClose }} hideCancel>
      <VStack gap={4}>
        {added !== null ? <Banner status="success" title={`${added} is connected.`} description="Tick the windows to share in Agentry Link." /> : (
          <>
            {services.length > 1 && (
              <Selector label="Sandbox service" options={services.map((service) => ({ value: service.id, label: service.name }))} value={serviceId} onChange={(id) => { if (id) setServiceId(id) }} />
            )}
            {error !== null && <Banner status="error" title={error} endContent={<Button label="Retry" size="sm" onClick={() => setRound((n) => n + 1)} />} />}
            {error === null && code === null && <Skeleton height={96} />}
            {code !== null && (
              <>
                <Text>In Agentry Link on that computer, type:</Text>
                <Line label="Address" value={code.address} />
                {isOver
                  ? <Banner status="warning" title="The code is too old." endContent={<Button label="New code" size="sm" onClick={() => setRound((n) => n + 1)} />} />
                  : <Line label="Code" value={code.code} />}
                {problem !== null && <Banner status="warning" title={problem} />}
                {!code.tools && <Banner status="warning" title="This sandbox service is an older version. Update it, or agents cannot use the computer." />}
              </>
            )}
          </>
        )}
      </VStack>
    </FormDialog>
  )
}
