'use client'

/** A step's model: picked from the model list, or any model id typed in; empty means the default model. */
import { modelSelectorOptions } from '@/api/model-options'
import type { ModelOption } from '@/api/types'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Selector } from '@astryxdesign/core/Selector'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import { onModelsChanged } from '@/api/models-changed'
import type { ModelKind } from '@/api/types'

const OTHER = '\u0000other'

export function ModelField({ value, onChange, kinds = ['chat'] }: { value: string; onChange(value: string): void; /** Which models to offer; a Decide step also offers decision models. */ kinds?: ModelKind[] }) {
  const [models, setModels] = useState<ModelOption[] | null>(null)
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    let live = true
    const load = () => api.models(kinds).then((list) => { if (live) setModels(list) }, () => { if (live) setModels([]) })
    void load()
    const stop = onModelsChanged(() => { void load() })
    return () => { live = false; stop() }
  }, [kinds.join(',')])
  const custom = value !== '' && models !== null && !models.some((model) => model.id === value)
  if (typing || custom) {
    return (
      <HStack gap={1} vAlign="end">
        <StackItem size="fill"><TextInput label="Model" value={value} placeholder="Model id" onChange={onChange} /></StackItem>
        <Button label="Pick from list" size="sm" variant="ghost" onClick={() => { setTyping(false); onChange('') }} />
      </HStack>
    )
  }
  return (
    <Selector
      label="Model"
      hasSearch
      hasClear
      placeholder="Default model"
      isLoading={models === null}
      options={[...modelSelectorOptions(models ?? []), { value: OTHER, label: 'Type a model id…' }]}
      value={value === '' ? null : value}
      onChange={(next) => {
        if (next === OTHER) { setTyping(true); return }
        onChange(next ?? '')
      }}
    />
  )
}
