'use client'

/** The Settings dialog's page list with a search box (`/` focuses it; Enter opens the first match). */
import { List, ListItem } from '@astryxdesign/core/List'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { filterSettingsPages, type SettingsPage, type SettingsPageId } from './settings-index'

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

export function SettingsSidebar({ page, onPick }: { page: SettingsPageId; onPick(id: SettingsPageId): void }) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const matches = filterSettingsPages(query)
  const own = matches.filter(entry => entry.id !== undefined)
  const elsewhere = matches.filter(entry => entry.href !== undefined)

  function open(entry: SettingsPage) {
    if (entry.id !== undefined) onPick(entry.id)
    else if (entry.href !== undefined) router.push(entry.href)
  }

  useEffect(() => {
    box.current?.querySelector('input')?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || isEditable(event.target)) return
      event.preventDefault()
      box.current?.querySelector('input')?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <VStack as="nav" aria-label="Settings sections" gap={2} padding={2} width="100%">
      <VStack ref={box}>
        <TextInput
          label="Search settings"
          isLabelHidden
          type="search"
          startIcon="search"
          placeholder="Search settings  /"
          value={query}
          onChange={setQuery}
          onEnter={() => { if (matches[0]) open(matches[0]) }}
        />
      </VStack>
      {matches.length === 0 && <Text type="supporting" color="secondary">No settings match “{query}”.</Text>}
      {own.length > 0 && (
        <List density="balanced">
          {own.map(entry => (
            <ListItem key={entry.id} label={entry.label} onClick={() => open(entry)} isSelected={page === entry.id} aria-current={page === entry.id ? 'page' : undefined} />
          ))}
        </List>
      )}
      {elsewhere.length > 0 && (
        <VStack gap={1}>
          <Text type="supporting" color="secondary">Elsewhere</Text>
          <List density="balanced">
            {elsewhere.map(entry => <ListItem key={entry.href} label={entry.label} href={entry.href} />)}
          </List>
        </VStack>
      )}
    </VStack>
  )
}
