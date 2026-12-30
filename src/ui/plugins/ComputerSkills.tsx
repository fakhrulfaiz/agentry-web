'use client'

/** The person's own skills on this computer (`~/.claude/skills` and the like), each copied into the library with one press. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useState } from 'react'
import { api } from '@/api/client'
import type { ComputerSkill, InstalledSkill } from '@/api/types'
import { FormDialog } from '@/ui/shared/FormDialog'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'

export function ComputerSkills({ skills, onAdded, onClose }: { skills: readonly ComputerSkill[]; onAdded(skill: InstalledSkill): void; onClose(): void }) {
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const wanted = query.trim().toLowerCase()
  const shown = skills.filter((skill) => `${skill.name} ${skill.description}`.toLowerCase().includes(wanted))
  const add = async (name: string) => {
    setBusy(name)
    setError(null)
    try {
      onAdded(await api.addComputerSkill(name))
      setAdded((now) => new Set(now).add(name))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setBusy(null)
    }
  }
  return (
    <FormDialog isOpen onClose={onClose} width={640} title="Skills on this computer" hideCancel action={{ label: 'Done', onClick: onClose }}>
      {error !== null && <Banner status="error" title={error} />}
      {skills.length > 8 && <TextInput label="Search" isLabelHidden placeholder="Search" value={query} onChange={setQuery} />}
      {shown.length === 0 ? <Text type="supporting">No skill matches.</Text> : (
        <SettingList>
          {shown.map((skill) => (
            <SettingRow
              key={skill.name}
              title={skill.name}
              description={skill.description.length > 140 ? `${skill.description.slice(0, 139)}…` : skill.description}
              control={skill.in_library || added.has(skill.name)
                ? <Text type="supporting" color="secondary">In library</Text>
                : <Button label={`Add ${skill.name} to library`} size="sm" variant="secondary" isLoading={busy === skill.name} isDisabled={busy !== null} onClick={() => void add(skill.name)}>Add to library</Button>}
            />
          ))}
        </SettingList>
      )}
    </FormDialog>
  )
}
