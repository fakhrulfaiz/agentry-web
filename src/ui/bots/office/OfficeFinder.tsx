'use client'

/** Everyone and everything in the office in one list: pick a bot to go to it, a server or a site to open it. */
import { HStack } from '@astryxdesign/core/HStack'
import { List, ListItem } from '@astryxdesign/core/List'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import * as stylex from '@stylexjs/stylex'
import { useState } from 'react'
import { OfficePanel } from './OfficePanel'

const styles = stylex.create({ scroll: { overflowY: 'auto', flexGrow: 1, minHeight: 0 } })

export interface FinderRow {
  id: string
  name: string
  /** Its state in words ("Working", "Needs you", a server's state). */
  state: string
  onPick(): void
}

export function OfficeFinder({ bots, servers, sites, note, onClose }: {
  bots: readonly FinderRow[]
  servers: readonly FinderRow[]
  sites: readonly FinderRow[]
  /** What the room cannot show (bots without a desk, servers past the racks). */
  note?: string
  onClose(): void
}) {
  const [query, setQuery] = useState('')
  const match = (rows: readonly FinderRow[]) => rows.filter((row) => row.name.toLowerCase().includes(query.trim().toLowerCase()))
  const groups = [
    { title: 'Bots', rows: match(bots) },
    { title: 'Servers', rows: match(servers) },
    { title: 'Sites', rows: match(sites) },
  ].filter((group) => group.rows.length > 0)
  return (
    <OfficePanel label="Find in the office" title="Find" onClose={onClose}>
      <TextInput label="Search" isLabelHidden placeholder="Search bots, servers, sites" value={query} onChange={setQuery} hasAutoFocus />
      <VStack gap={3} xstyle={styles.scroll}>
        {groups.length === 0 && <Text type="supporting" color="secondary">Nothing matches.</Text>}
        {groups.map((group) => (
          <VStack key={group.title} gap={1}>
            <Text type="supporting" color="secondary">{group.title}</Text>
            <List density="compact">
              {group.rows.map((row) => (
                <ListItem key={row.id} label={row.name} onClick={row.onPick} endContent={<HStack><Text type="supporting" color="secondary">{row.state}</Text></HStack>} />
              ))}
            </List>
          </VStack>
        ))}
      </VStack>
      {note && <Text type="supporting" color="secondary">{note}</Text>}
    </OfficePanel>
  )
}
