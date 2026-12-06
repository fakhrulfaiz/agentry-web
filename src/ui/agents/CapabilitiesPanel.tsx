'use client'

/**
 * The Capabilities part of a Tools tab: pick the preset the agent follows, see each tool group's mode
 * against it, and Save as preset. Used for agents and bots (the same API fields); knows neither by name.
 */
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { Selector } from '@astryxdesign/core/Selector'
import { StackItem } from '@astryxdesign/core/Layout'
import { Banner } from '@astryxdesign/core/Banner'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useState } from 'react'
import { baseModes, effectiveModes } from '@/agents/capabilities'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { AgentPreset, ToolGroupInfo, ToolGroupModes } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { CapabilitiesBlock } from '@/ui/shared/CapabilitiesBlock'
import { FormDialog } from '@/ui/shared/FormDialog'

/** The shipped preset an agent with `preset: null` follows. */
const DEFAULT_PRESET = 'standard'

export function CapabilitiesPanel({ groups, presets, kind = 'agent', preset, toolGroups, onChange, onPresetSaved }: {
  groups: ToolGroupInfo[]
  presets: AgentPreset[]
  kind?: 'agent' | 'bot'
  preset: string | null
  toolGroups: ToolGroupModes
  onChange(next: { preset: string | null; toolGroups: ToolGroupModes }): void
  /** After "Save as preset": the agent now follows the new preset. */
  onPresetSaved(): Promise<AgentPreset[]>
}) {
  const current = presets.find((p) => p.id === (preset ?? DEFAULT_PRESET)) ?? null
  const base = baseModes(groups, current, kind)
  const [saving, setSaving] = useState(false)
  const [name, setName] = useState('')
  const [line, setLine] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (groups.length === 0) return null

  async function saveAsPreset() {
    setBusy(true)
    setError(null)
    try {
      const created = await api.createPreset({ name: name.trim(), description: line.trim() || undefined, tool_groups: effectiveModes(base, toolGroups) })
      await onPresetSaved()
      onChange({ preset: created.id, toolGroups: {} })
      setSaving(false)
    } catch (err) {
      if (isSignedOut(err)) return goToLogin()
      setError(err instanceof ApiError ? err.message : 'Could not save the preset.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <VStack gap={4}>
      {presets.length > 0 && (
        <HStack gap={3} vAlign="end" wrap="wrap">
          <StackItem size="fill">
            <Selector
              label="Preset"
              options={presets.map((p) => ({ value: p.id, label: p.name }))}
              value={preset ?? DEFAULT_PRESET}
              onChange={(id) => onChange({ preset: String(id), toolGroups: {} })}
            />
          </StackItem>
          <Button label="Save as preset" variant="ghost" onClick={() => { setName(''); setLine(''); setError(null); setSaving(true) }} />
        </HStack>
      )}
      <CapabilitiesBlock groups={groups} base={base} overrides={toolGroups} baseName={current?.name ?? null} onChange={(next) => onChange({ preset, toolGroups: next })} />
      <FormDialog
        isOpen={saving}
        onClose={() => setSaving(false)}
        title="Save as preset"
        subtitle="Keeps these tool groups as a starting point for other agents."
        isBusy={busy}
        action={{ label: 'Save preset', isLoading: busy, isDisabled: !name.trim() }}
        onSubmit={(e) => { e.preventDefault(); if (name.trim()) void saveAsPreset() }}
      >
        {error !== null && <Banner status="error" title={error} />}
        <TextInput label="Name" value={name} onChange={setName} isRequired />
        <TextInput label="One line" description="What agents on this preset are for." value={line} onChange={setLine} />
      </FormDialog>
    </VStack>
  )
}
