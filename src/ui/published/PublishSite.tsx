'use client'

/** Describe a site, pick who builds it and where it goes; the chosen agent builds it and asks before publishing. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { HStack } from '@astryxdesign/core/HStack'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import { ApiError, isSignedOut } from '@/api/client'
import type { PublishDestination } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { hostName, publishPrompt, SITE_STARTERS } from '@/publish/hosts'

export interface SiteBuilders {
  /** Who can build, when the page offers a choice (empty: a new chat does). */
  options: readonly { value: string; label: string }[]
  /** Send the request to one of them and open that chat. */
  send(builderId: string, message: string): Promise<void>
}

export function PublishSite({ hosts, builders, onNewChat }: {
  /** Hosts a site can go to now. */
  hosts: readonly PublishDestination[]
  builders: SiteBuilders | undefined
  onNewChat(message: string): void
}) {
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<PublishDestination | null>(null)
  const [builder, setBuilder] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const host = picked !== null && hosts.includes(picked) ? picked : hosts[0]!
  const builderId = builder ?? builders?.options[0]?.value ?? null
  const needsBuilder = builders !== undefined && builderId === null

  const submit = async () => {
    const message = publishPrompt(text, host)
    if (builders === undefined) return onNewChat(message)
    setBusy(true)
    setError(null)
    try {
      await builders.send(builderId!, message)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not send the request.')
      setBusy(false)
    }
  }

  return (
    <Card padding={4}>
      <VStack gap={3}>
        <TextArea label="What should the site be?" description="A starter is the start of a sentence: finish it." value={text} onChange={setText} rows={3} />
        <HStack gap={1} wrap="wrap" role="group" aria-label="Start from">
          {SITE_STARTERS.map((starter) => <Token key={starter.label} label={starter.label} size="sm" onClick={() => setText(starter.text)} />)}
        </HStack>
        <HStack gap={3} vAlign="end" hAlign="between" wrap="wrap">
          <HStack gap={3} wrap="wrap">
            {builders !== undefined && <Selector label="Built by" options={[...builders.options]} value={builderId ?? undefined} onChange={setBuilder} />}
            <Selector label="Publish to" options={hosts.map((id) => ({ value: id, label: hostName(id) }))} value={host} onChange={(value) => setPicked(value as PublishDestination)} />
          </HStack>
          <Button label="Build and publish" variant="primary" isLoading={busy} isDisabled={text.trim() === '' || SITE_STARTERS.some((starter) => starter.text.trim() === text.trim()) || needsBuilder} onClick={() => void submit()} />
        </HStack>
        <Text type="supporting" color="secondary">You approve in the chat before anything goes online. .env and key files are never uploaded.</Text>
        {needsBuilder && <Banner status="warning" title="Create a bot first, then it can build your site." />}
        {error !== null && <Banner status="error" title={error} />}
      </VStack>
    </Card>
  )
}
