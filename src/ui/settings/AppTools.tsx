'use client'

/**
 * Plugins > Connectors: the user's saved app tools (wrapper tools Agentry makes for an app's action),
 * one row each with Delete behind a confirmation. Hidden while loading; shows one line when empty.
 */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Card } from '@astryxdesign/core/Card'
import { List, ListItem } from '@astryxdesign/core/List'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { TrashIcon } from '@heroicons/react/24/outline'
import { useEffect, useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import type { AppToolEntry } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { AppLogo } from '@/ui/shared/AppLogo'

export function AppTools() {
  const [tools, setTools] = useState<AppToolEntry[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [target, setTarget] = useState<AppToolEntry | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    api.listAppTools().then(
      (list) => live && setTools(list.data),
      (e) => {
        if (isSignedOut(e)) goToLogin()
        else if (live) setFailed(true)
      },
    )
    return () => {
      live = false
    }
  }, [])

  async function remove() {
    if (!target || busy) return
    setBusy(true)
    try {
      await api.deleteAppTool(target.id)
      setTools((rows) => rows?.filter((r) => r.id !== target.id) ?? null)
      setTarget(null)
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setError('Could not delete the app tool. Try again.')
    } finally {
      setBusy(false)
    }
  }

  if (tools === null || failed) return null
  return (
    <VStack gap={2}>
      {tools.length === 0 ? (
        <Text type="supporting">No app tools yet. Ask Agentry to save one for an app you use often.</Text>
      ) : (
        <Card padding={2}>
          <List density="compact" hasDividers aria-label="App tools">
            {tools.map((t) => (
              <ListItem
                key={t.id}
                startContent={<AppLogo slug={t.app} name={t.app} size={24} />}
                label={<Text type="code">{t.name}</Text>}
                description={
                  <VStack gap={0}>
                    <Text type="supporting" size="sm" maxLines={1}>{t.description}</Text>
                    <Text type="supporting" size="sm" maxLines={1}>
                      {`runs ${t.slug}${t.inputs.length > 0 ? ` · inputs: ${t.inputs.join(', ')}` : ''}${t.write ? ' · Writes, asks first' : ''}`}
                    </Text>
                  </VStack>
                }
                endContent={
                  <IconButton
                    label={`Delete ${t.name}`}
                    tooltip="Delete"
                    variant="ghost"
                    size="sm"
                    icon={<Icon icon={TrashIcon} size="sm" />}
                    onClick={() => {
                      setError(null)
                      setTarget(t)
                    }}
                  />
                }
              />
            ))}
          </List>
        </Card>
      )}
      <AlertDialog
        isOpen={target !== null}
        onOpenChange={(open) => !open && setTarget(null)}
        title="Delete app tool?"
        description={error ?? `Delete app tool ${target?.name ?? ''}? Agents stop seeing it in new chats.`}
        actionLabel="Delete"
        onAction={remove}
        isActionLoading={busy}
      />
    </VStack>
  )
}
