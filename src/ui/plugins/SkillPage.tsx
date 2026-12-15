'use client'

/**
 * A skill as its own page (`/plugins/skills/[name]`): header, then Overview and Files tabs. The tab is
 * `?tab=overview|files` and the open file `?file=path`, so a link can open either.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Link } from '@astryxdesign/core/Link'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { SkillManifest, SkillView } from '@/api/types'
import { IconTile } from '@/ui/shared/IconTile'
import { useSectionHref } from '@/ui/shell/section-href'
import { resolveFile } from '@/skills/skill-files'
import { SkillFiles, downloadSkill } from './SkillFiles'
import { KIND_LABEL, SkillOverview } from './SkillOverview'
import { skillVisual } from './skill-visual'

const styles = stylex.create({ column: { marginInline: 'auto' } })

type Tabs = 'overview' | 'files'

export function SkillPage({ name }: { name: string }) {
  const href = useSectionHref()
  const router = useRouter()
  const params = useSearchParams()
  const tab: Tabs = params.get('tab') === 'files' ? 'files' : 'overview'
  const [view, setView] = useState<SkillView | null>(null)
  const [manifest, setManifest] = useState<SkillManifest | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [skipped, setSkipped] = useState<string[]>([])

  useEffect(() => {
    setView(null)
    setManifest(null)
    setUnavailable(false)
    setSkipped([])
    let alive = true
    api.viewSkill(name).then(
      (v) => {
        if (!alive) return
        setView(v)
        if (v.id) api.getSkill(v.id).then((m) => alive && setManifest(m), () => undefined)
      },
      () => alive && setUnavailable(true),
    )
    return () => { alive = false }
  }, [name])

  const choose = (value: string) => {
    const next = new URLSearchParams(params.toString())
    next.set('tab', value)
    if (value !== 'files') next.delete('file')
    router.replace(href(`/plugins/skills/${encodeURIComponent(name)}?${next.toString()}`), { scroll: false })
  }

  const chooseFile = (path: string) => {
    const next = new URLSearchParams(params.toString())
    next.set('tab', 'files')
    next.set('file', path)
    router.replace(href(`/plugins/skills/${encodeURIComponent(name)}?${next.toString()}`), { scroll: false })
  }

  const download = () => {
    if (!view) return
    setDownloading(true)
    void downloadSkill(name, view.files)
      .then((r) => setSkipped(r.skipped))
      .catch(() => setSkipped([]))
      .finally(() => setDownloading(false))
  }

  const visual = skillVisual({ name, kind: view?.kind ?? 'builtin' })
  return (
    <VStack gap={5} width="100%" maxWidth={1100} paddingInline={4} paddingBlockStart={8} paddingBlockEnd={10} xstyle={styles.column}>
        <Link href={href('/plugins?tab=skills')}>Plugins</Link>
        <HStack gap={3} vAlign="center">
          <IconTile icon={visual.icon} hue={visual.hue} size="lg" />
          <Text weight="medium" size="lg">/{name}</Text>
          {view && <Token label={KIND_LABEL[view.kind]} size="sm" />}
          <StackItem size="fill" />
          {view && <Button label="Download" variant="secondary" isLoading={downloading} onClick={download} />}
        </HStack>
        {unavailable ? (
          <Banner status="warning" title="This skill could not be loaded." />
        ) : !view ? (
          <Skeleton height={240} />
        ) : (
          <VStack gap={4}>
            {skipped.length > 0 && <Banner status="warning" title={`Left out of the zip: ${skipped.join(', ')}`} isDismissable onDismiss={() => setSkipped([])} />}
            <TabList value={tab} onChange={choose} hasDivider aria-label="Skill">
              <Tab value="overview" label="Overview" />
              <Tab value="files" label={`Files · ${String(view.files.length)}`} />
            </TabList>
            {tab === 'overview' ? <SkillOverview view={view} manifest={manifest} /> : <SkillFiles name={name} view={view} file={resolveFile(view.files, params.get('file'))} onFile={chooseFile} />}
          </VStack>
        )}
    </VStack>
  )
}
