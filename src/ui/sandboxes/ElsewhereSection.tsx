'use client'

/** The person's sandboxes that another Agentry, or the service's own page, made: seen here, and used here when asked for. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { ElsewhereSandbox, SandboxEnvironment, SandboxServiceList } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { EntityCard } from '@/ui/cards/EntityCard'
import { Section } from './EnvironmentCard'

export function ElsewhereSection({ services, environments, onUsed }: {
  services: SandboxServiceList | null
  /** Read again whenever this Agentry's own list changes. */
  environments: readonly SandboxEnvironment[]
  onUsed(environment: SandboxEnvironment): void
}) {
  const [found, setFound] = useState<ElsewhereSandbox[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const known = environments.map((env) => env.id).join()
  useEffect(() => {
    let live = true
    // An older API has no such list: the section stays away.
    void Promise.resolve().then(() => api.listElsewhereSandboxes()).then((list) => { if (live && Array.isArray(list?.data)) setFound(list.data) }, () => undefined)
    return () => { live = false }
  }, [known])

  async function use(sandbox: ElsewhereSandbox) {
    setBusy(sandbox.id)
    setError(null)
    try {
      const environment = await api.useElsewhereSandbox(sandbox.id)
      setFound((all) => all.filter((one) => one.id !== sandbox.id))
      onUsed(environment)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : `Could not use ${sandbox.name} here.`)
    } finally {
      setBusy(null)
    }
  }

  if (found.length === 0) return null
  return (
    <VStack gap={2}>
      {error !== null && <Banner status="error" title={error} />}
      <Section title="Made elsewhere" count={found.length}>
        {found.map((sandbox) => {
          const where = services?.data.find((service) => service.id === sandbox.service_id)?.name
          return (
            <EntityCard key={sandbox.id} title={sandbox.name} trailing={<Button label="Use here" size="sm" isLoading={busy === sandbox.id} onClick={() => void use(sandbox)} />}>
              <Text type="supporting" color="secondary">{[sandbox.state === 'running' ? 'Running' : sandbox.state === 'stopped' ? 'Stopped' : undefined, where].filter(Boolean).join(' · ')}</Text>
            </EntityCard>
          )
        })}
      </Section>
    </VStack>
  )
}
