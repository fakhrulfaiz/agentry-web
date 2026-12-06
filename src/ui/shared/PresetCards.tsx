'use client'

/** A row of preset cards to start from: name, one line and its first-message token cost; the chosen one is marked. */
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { tokenWords } from '@/agents/capabilities'
import type { AgentPreset } from '@/api/types'

const styles = stylex.create({
  grid: { display: 'grid', gap: 8, margin: 0, padding: 0, gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' },
  card: {
    display: 'block', textAlign: 'start', cursor: 'pointer', padding: 12, minWidth: 0,
    borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], borderRadius: radiusVars['--radius-container'],
    backgroundColor: colorVars['--color-background-card'], color: 'inherit', font: 'inherit',
  },
  chosen: { borderColor: colorVars['--color-accent'], borderWidth: 2, padding: 11 },
})

export function PresetCards({ presets, value, onChange }: { presets: AgentPreset[]; value: string | null; onChange(id: string): void }) {
  return (
    <div role="radiogroup" aria-label="Start from a preset" {...stylex.props(styles.grid)}>
      {presets.map((p) => (
        <button key={p.id} type="button" role="radio" aria-checked={value === p.id} onClick={() => onChange(p.id)} {...stylex.props(styles.card, value === p.id && styles.chosen)}>
          <VStack gap={0.5}>
            <Text weight="medium" maxLines={1}>{p.name}</Text>
            <Text type="supporting" color="secondary" maxLines={2}>{p.description}</Text>
            <Text type="supporting" color="secondary">{tokenWords(p.estimated_tokens)}</Text>
          </VStack>
        </button>
      ))}
    </div>
  )
}
