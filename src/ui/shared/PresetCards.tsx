'use client'

/** Preset choices to start from: a radio group (arrow keys move the choice) with name, full line and first-message token cost. */
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { tokenWords } from '@/agents/capabilities'
import type { AgentPreset } from '@/api/types'

export function PresetCards({ presets, value, onChange }: { presets: AgentPreset[]; value: string | null; onChange(id: string): void }) {
  return (
    <RadioList label="Start from a preset" isLabelHidden value={value ?? ''} onChange={onChange}>
      {presets.map((p) => (
        <RadioListItem
          key={p.id}
          value={p.id}
          label={p.name}
          description={`${p.description} ${tokenWords(p.estimated_tokens)[0].toUpperCase()}${tokenWords(p.estimated_tokens).slice(1)}.`}
        />
      ))}
    </RadioList>
  )
}
