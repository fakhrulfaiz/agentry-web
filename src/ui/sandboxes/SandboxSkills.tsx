'use client'

/** A sandbox's own skills (`.agents/skills` in its workspace), read-only; each opens on the skill page. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { Token } from '@astryxdesign/core/Token'
import { VStack } from '@astryxdesign/core/VStack'
import { useCallback, useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { EnvironmentSkill } from '@/api/types'
import { CardGrid, EntityCard } from '@/ui/cards/EntityCard'
import { skillVisual } from '@/ui/plugins/skill-visual'
import { IconTile } from '@/ui/shared/IconTile'
import { useSectionHref } from '@/ui/shell/section-href'

export function SandboxSkills({ environmentId }: { environmentId: string; environmentName: string }) {
  const href = useSectionHref()
  const [skills, setSkills] = useState<EnvironmentSkill[] | null>(null)
  const [unavailable, setUnavailable] = useState(false)

  const load = useCallback(async () => {
    try {
      const page = await api.listEnvironmentSkills(environmentId)
      setSkills(page.data)
      setUnavailable(page.unavailable === true)
    } catch {
      setSkills([])
      setUnavailable(true)
    }
  }, [environmentId])
  useEffect(() => { void load() }, [load])

  if (skills === null) return <Skeleton height={120} />
  return (
    <VStack gap={3}>
      {unavailable && <Banner status="warning" title="Couldn't reach the sandbox to read its skills." endContent={<Button label="Retry" size="sm" onClick={() => void load()} />} />}
      {skills.length === 0 ? (
        !unavailable && <EmptyState title="No skills in .agents/skills" />
      ) : (
        <CardGrid label="Sandbox skills" layout="rows">
          {skills.map((s) => {
            const visual = skillVisual({ name: s.name, kind: 'sandbox' })
            return (
              <EntityCard
                key={s.name}
                href={href(`/plugins/skills/${encodeURIComponent(s.name)}?environment=${encodeURIComponent(environmentId)}`)}
                title={s.name}
                leading={<IconTile icon={visual.icon} hue={visual.hue} />}
                trailing={s.has_scripts ? <Token label="Has scripts" size="sm" color="orange" /> : undefined}
              >
                <Text type="supporting" color="secondary" maxLines={2}>{s.description}</Text>
              </EntityCard>
            )
          })}
        </CardGrid>
      )}
    </VStack>
  )
}
