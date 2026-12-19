'use client'

/** A skill's Files tab: the folder tree beside a preview of the chosen file, and the zip download. */
import { Banner } from '@astryxdesign/core/Banner'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { StackItem } from '@astryxdesign/core/Layout'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Selector } from '@astryxdesign/core/Selector'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { colorVars, radiusVars } from '@astryxdesign/core/theme/tokens.stylex'
import { CodeBracketIcon, EyeIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { useEffect, useMemo, useState } from 'react'
import { api } from '@/api/client'
import type { SkillView } from '@/api/types'
import { buildSkillZip, isMarkdownFile, skillTree, skillZipName, stripFrontmatter } from '@/skills/skill-files'
import { Markdown } from '@/ui/chat/Markdown'
import { FileTree } from '@/ui/preview/FileTree'
import { SECTION_NAV_QUERY } from '@/ui/shared/SectionNav'
import { formatSize } from './SkillDialogs'
import { languageOf } from './skill-visual'

const styles = stylex.create({
  frame: {
    display: 'flex',
    alignItems: 'stretch',
    minHeight: '24rem',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colorVars['--color-border'],
    borderRadius: radiusVars['--radius-container'],
    overflow: 'hidden',
  },
  tree: { width: '18rem', flexShrink: 0, borderInlineEndWidth: 1, borderInlineEndStyle: 'solid', borderInlineEndColor: colorVars['--color-border'], overflow: 'auto' },
  preview: { flex: 1, minWidth: 0, padding: 16 },
})

interface Loaded {
  content?: string
  error?: string
}

/** Reads every file, leaves out those that fail, and saves the zip through the browser. */
export async function downloadSkill(name: string, files: { path: string }[], environmentId?: string): Promise<{ skipped: string[] }> {
  const read: { path: string; content: string }[] = []
  const skipped: string[] = []
  for (const f of files) {
    try {
      read.push({ path: f.path, content: (await (environmentId ? api.readEnvironmentSkillFile(environmentId, name, f.path) : api.readSkillFile(name, f.path))).content })
    } catch {
      skipped.push(f.path)
    }
  }
  const blob = new Blob([buildSkillZip(name, read) as BlobPart], { type: 'application/zip' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = skillZipName(name)
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
  return { skipped }
}

export function SkillFiles({ name, view, file, onFile, environmentId }: { name: string; view: SkillView; file: string; onFile(path: string): void; environmentId?: string }) {
  const isWide = useMediaQuery(SECTION_NAV_QUERY)
  const tree = useMemo(() => skillTree(view.files), [view.files])
  const [loaded, setLoaded] = useState<Record<string, Loaded>>(() => ({ 'SKILL.md': { content: view.skill_md } }))
  const [showCode, setShowCode] = useState(false)

  useEffect(() => {
    if (loaded[file]) return
    let alive = true
    void (environmentId ? api.readEnvironmentSkillFile(environmentId, name, file) : api.readSkillFile(name, file)).then(
      (f) => alive && setLoaded((cur) => ({ ...cur, [file]: { content: f.content } })),
      (e: unknown) => alive && setLoaded((cur) => ({ ...cur, [file]: { error: e instanceof Error ? e.message : 'This file cannot be shown.' } })),
    )
    return () => { alive = false }
  }, [file, name, loaded, environmentId])

  const current = loaded[file]
  const markdown = isMarkdownFile(file)
  const body = !current ? (
    <Skeleton height={160} />
  ) : current.error !== undefined ? (
    <Banner status="warning" title={current.error} />
  ) : markdown && !showCode ? (
    <Markdown text={stripFrontmatter(current.content ?? '')} />
  ) : (
    <CodeBlock code={current.content ?? ''} language={languageOf(file)} hasLineNumbers />
  )

  const preview = (
    <VStack gap={3}>
      <HStack gap={2} vAlign="center">
        <StackItem size="fill"><Text type="supporting" color="secondary" maxLines={1}>/{file}</Text></StackItem>
        {markdown && (
          <SegmentedControl label="View" size="sm" value={showCode ? 'code' : 'preview'} onChange={(v) => setShowCode(v === 'code')}>
            <SegmentedControlItem value="preview" label="Preview" isLabelHidden icon={<Icon icon={EyeIcon} size="sm" />} />
            <SegmentedControlItem value="code" label="Code" isLabelHidden icon={<Icon icon={CodeBracketIcon} size="sm" />} />
          </SegmentedControl>
        )}
      </HStack>
      {body}
    </VStack>
  )

  if (!isWide)
    return (
      <VStack gap={3}>
        <Selector label="File" isLabelHidden value={file} onChange={(v) => v && onFile(v)} options={view.files.map((f) => ({ value: f.path, label: f.path }))} />
        {preview}
      </VStack>
    )
  return (
    <div {...stylex.props(styles.frame)}>
      <div {...stylex.props(styles.tree)}>
        <FileTree
          tree={tree}
          current={file}
          onOpen={onFile}
          expandTop
          renderEnd={(node) => (node.size !== undefined ? <Text type="supporting" color="secondary">{formatSize(node.size)}</Text> : null)}
        />
      </div>
      <div {...stylex.props(styles.preview)}>{preview}</div>
    </div>
  )
}
