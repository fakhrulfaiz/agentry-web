'use client'

/**
 * The start form for slides or a website: a topic, (for slides) how many, and a style. Create hands the
 * finished first message to `onCreate`; the last style is remembered in this browser.
 */
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import { createMessage, type CreateKind } from '@/artifacts/create'
import { CREATE_STYLES, DEFAULT_STYLE_ID, STYLE_IDS } from '@/artifacts/styles'
import { useStoredChoice } from '@/ui/shared/FilterChips'

/** The reasoning effort of a create form's first message: the lowest level every model offers, for a faster first result. */
export const CREATE_EFFORT = 'low' as const

const COUNTS = ['3', '5', '8', '12'] as const

function Swatches({ colors }: { colors: readonly string[] }) {
  return (
    <HStack gap={0.5} paddingInlineEnd={1} aria-hidden>
      {colors.map((color) => (
        <span key={color} style={{ inlineSize: 12, blockSize: 12, borderRadius: '50%', background: color, boxShadow: 'inset 0 0 0 1px rgba(128,128,128,0.4)' }} />
      ))}
    </HStack>
  )
}

export function CreateForm({ kind, onCreate, isBusy }: { kind: CreateKind; onCreate(text: string): void; isBusy?: boolean }) {
  const [topic, setTopic] = useState('')
  const [count, setCount] = useStoredChoice<(typeof COUNTS)[number]>('create-slides-count', '5', COUNTS)
  const [styleId, setStyleId] = useStoredChoice('create-style', DEFAULT_STYLE_ID, STYLE_IDS)
  const ready = topic.trim() !== '' && !isBusy
  const create = () => {
    if (ready) onCreate(createMessage(kind, topic, styleId, kind === 'slides' ? Number(count) : undefined))
  }
  return (
    <VStack gap={5} width="100%" maxWidth={560} hAlign="stretch" data-testid="create-form">
      <Heading level={1}>{kind === 'slides' ? 'New slides' : 'New website'}</Heading>
      <TextInput
        label={kind === 'slides' ? 'Topic' : 'What it is for'}
        value={topic}
        onChange={setTopic}
        onEnter={create}
        hasAutoFocus
      />
      {kind === 'slides' && (
        <VStack gap={1}>
          <Text type="supporting">Slides</Text>
          <HStack gap={1} wrap="wrap" role="group" aria-label="Slides">
            {COUNTS.map((n) => (
              <Button key={n} size="sm" variant={n === count ? 'secondary' : 'ghost'} label={n} aria-pressed={n === count} onClick={() => setCount(n)} />
            ))}
          </HStack>
        </VStack>
      )}
      <VStack gap={1}>
        <Text type="supporting">Style</Text>
        <HStack gap={1} wrap="wrap" role="group" aria-label="Style">
          {CREATE_STYLES.map((style) => (
            <Button
              key={style.id}
              size="sm"
              variant={style.id === styleId ? 'secondary' : 'ghost'}
              label={style.name}
              aria-pressed={style.id === styleId}
              icon={<Swatches colors={style.swatches} />}
              onClick={() => setStyleId(style.id)}
            />
          ))}
        </HStack>
      </VStack>
      <HStack>
        <Button variant="primary" label="Create" isDisabled={!ready} onClick={create} />
      </HStack>
    </VStack>
  )
}
