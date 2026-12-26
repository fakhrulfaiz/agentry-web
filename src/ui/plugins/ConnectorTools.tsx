'use client'

/**
 * The tools one connector offers, in a dialog: search them and save one as an app tool.
 */
import { ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { List, ListItem } from '@astryxdesign/core/List'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useState } from 'react'
import { api, ApiError, isSignedOut } from '@/api/client'
import type { AppAction } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { FormDialog } from '@/ui/shared/FormDialog'
import { useSectionHref } from '@/ui/shell/section-href'

const PAGE = 60

export function ConnectorTools({ app, name, onClose }: { app: string; name: string; onClose(): void }) {
  const [actions, setActions] = useState<AppAction[] | null>(null)
  const [saved, setSaved] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const href = useSectionHref()

  useEffect(() => {
    let live = true
    Promise.all([api.listAppActions(app), api.listAppTools()]).then(
      ([list, tools]) => {
        if (!live) return
        setActions(list.data)
        setSaved(new Set(tools.data.map((t) => t.slug)))
      },
      (e) => {
        if (isSignedOut(e)) return goToLogin()
        if (!live) return
        setActions([])
        setError(`Could not load the tools of ${name}. Try again.`)
      },
    )
    return () => {
      live = false
    }
  }, [app, name])

  async function make(action: AppAction) {
    if (busy !== null) return
    setBusy(action.slug)
    setError(null)
    try {
      await api.createAppTool(app, action.slug)
      setSaved((before) => new Set(before).add(action.slug))
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setError(e instanceof ApiError && e.status === 400 ? e.message : 'Could not make the app tool. Try again.')
    } finally {
      setBusy(null)
    }
  }

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const found = (actions ?? []).filter((a) => {
    const text = `${a.title} ${a.slug} ${a.description}`.toLowerCase()
    return words.every((w) => text.includes(w))
  })

  return (
    <FormDialog isOpen onClose={onClose} title={`${name} tools`} width={680} hideCancel action={{ label: 'Done', onClick: onClose }}>
      <TextInput
        label="Search tools"
        isLabelHidden
        placeholder={actions === null || actions.length === 0 ? 'Search tools' : `Search ${String(actions.length)} tools`}
        type="search"
        value={query}
        onChange={(value) => {
          setQuery(value)
          setShown(PAGE)
        }}
      />
      {error !== null && <Banner status="error" title={error} />}
      {actions === null && <Text type="supporting" color="secondary" role="status">Loading tools…</Text>}
      {actions !== null && actions.length > 0 && found.length === 0 && <Text type="supporting" color="secondary" role="status">No tools match your search.</Text>}
      {found.length > 0 && (
        <Card padding={2}>
          <List density="compact" hasDividers aria-label={`${name} tools`}>
            {found.slice(0, shown).map((action) => (
              <ListItem
                key={action.slug}
                label={action.title}
                description={
                  <VStack gap={0}>
                    <Text type="supporting" size="sm" maxLines={2}>{action.description}</Text>
                    {action.write && <Text type="supporting" size="sm">Writes, asks first</Text>}
                  </VStack>
                }
                endContent={
                  saved.has(action.slug) ? (
                    <IconButton label={`Open ${action.title}`} tooltip="Open" icon={<Icon icon={ArrowTopRightOnSquareIcon} size="sm" />} size="sm" variant="ghost" href={href(`/plugins?tab=tools&tool=${encodeURIComponent(`app:${action.slug}`)}`)} />
                  ) : (
                    <Button label="Make app tool" aria-label={`Make app tool: ${action.title}`} size="sm" variant="secondary" isLoading={busy === action.slug} isDisabled={busy !== null && busy !== action.slug} onClick={() => void make(action)} />
                  )
                }
              />
            ))}
          </List>
        </Card>
      )}
      {found.length > shown && <Button label="Show more" variant="ghost" onClick={() => setShown((n) => n + PAGE)} />}
    </FormDialog>
  )
}
