'use client'

/**
 * The side menu of an editor dialog (astryx's settings-dialog layout): one row per section with a short
 * note, the current one marked. Shown on wide screens; narrow ones use tabs.
 */
import { List, ListItem } from '@astryxdesign/core/List'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'

/** From this width the editor dialogs show their sections in a side menu. */
export const SECTION_NAV_QUERY = '(min-width: 900px)'

export function SectionNav<T extends string>({
  label,
  sections,
  value,
  onChange,
}: {
  label: string
  sections: readonly { value: T; label: string; note?: string; /** `attention` shows the note as an amber token (something waits for you). */ tone?: 'attention'; /** The section does not apply now; the note says why. */ isDisabled?: boolean }[]
  value: T
  onChange(value: T): void
}) {
  return (
    <VStack role="navigation" aria-label={label} padding={2}>
      <List density="balanced">
        {sections.map((s) => (
          <ListItem
            key={s.value}
            label={s.label}
            isSelected={s.value === value}
            isDisabled={s.isDisabled}
            onClick={() => onChange(s.value)}
            endContent={s.note ? (s.tone === 'attention' ? <Token label={s.note} size="sm" color="yellow" /> : <Text type="supporting" color="secondary">{s.note}</Text>) : undefined}
          />
        ))}
      </List>
    </VStack>
  )
}
