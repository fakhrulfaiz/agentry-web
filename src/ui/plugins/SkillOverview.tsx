'use client'

/** A skill's Overview tab: its description and SKILL.md beside a column of facts. */
import { Link } from '@astryxdesign/core/Link'
import { StackItem } from '@astryxdesign/core/Layout'
import { HStack } from '@astryxdesign/core/HStack'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'
import type { SkillManifest, SkillView } from '@/api/types'
import { stripFrontmatter } from '@/skills/skill-files'
import { Markdown } from '@/ui/chat/Markdown'
import { DefinitionRow } from '@/ui/shared/DefinitionRow'

const styles = stylex.create({
  main: { minWidth: 0 },
  side: { width: '14rem', flexShrink: 0 },
})

const KIND_LABEL = { builtin: 'Built-in', library: 'Library', private: 'This agent only', project: 'Project', sandbox: 'Sandbox' } as const

/** Where a skill lives, as words: "Project: Website work", "Sandbox: Test", or just the kind. */
export function kindLabel(kind: SkillView['kind'], scopeName?: string | null): string {
  return (kind === 'project' || kind === 'sandbox') && scopeName ? `${KIND_LABEL[kind]}: ${scopeName}` : KIND_LABEL[kind]
}
const SOURCE_LABEL = { upload: 'Upload', editor: 'Editor', chat: 'Chat' } as const

export function SkillOverview({ view, manifest, scopeName }: { view: SkillView; manifest: SkillManifest | null; scopeName?: string | null }) {
  const skill = manifest?.skill
  const rows: { label: string; value: ReactNode }[] = [{ label: 'Kind', value: kindLabel(view.kind, scopeName) }]
  if (skill) {
    if (skill.source === 'github' && skill.origin) {
      const { repo, ref, path } = skill.origin
      rows.push({ label: 'Source', value: <Link href={`https://github.com/${repo}/tree/${ref}/${path}`} isExternalLink>{repo}</Link> })
    } else if (skill.source !== 'github') {
      rows.push({ label: 'Source', value: SOURCE_LABEL[skill.source] })
    }
    rows.push({ label: 'Used by', value: String(skill.used_by.length) })
    rows.push({ label: 'Status', value: skill.status === 'active' ? 'Active' : 'Pending review' })
    rows.push({ label: 'Updated', value: new Date(skill.updated_at * 1000).toLocaleDateString() })
    if (skill.has_scripts) rows.push({ label: 'Scripts', value: 'Yes' })
  }
  return (
    <HStack gap={6} vAlign="start">
      <StackItem size="fill" xstyle={styles.main}>
        <VStack gap={3}>
          {view.description && <Text color="secondary">{view.description}</Text>}
          <Markdown text={stripFrontmatter(view.skill_md)} />
        </VStack>
      </StackItem>
      <div {...stylex.props(styles.side)}>
        <VStack gap={3}>
          {rows.map((r) => (
            <DefinitionRow key={r.label} label={r.label}>{r.value}</DefinitionRow>
          ))}
        </VStack>
      </div>
    </HStack>
  )
}
