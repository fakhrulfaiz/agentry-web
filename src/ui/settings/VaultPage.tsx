'use client'

/**
 * Settings → Vault: keys and tokens agents use in sandbox chats without seeing them. Values go up when saved and are
 * never read back; the list shows the name, note, who may use it and the last 4 characters.
 */
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Button } from '@astryxdesign/core/Button'
import { Banner } from '@astryxdesign/core/Banner'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useEffect, useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import type { VaultSecret, VaultSource } from '@/api/types'
import { useFeature } from '@/ui/shell/features'
import { goToLogin } from '@/chat/use-conversation'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { VaultSources } from './VaultSources'
import { VaultSecretDialog, type AgentChoice } from './VaultSecretDialog'

function whoMayUse(secret: VaultSecret, agents: readonly AgentChoice[]): string {
  if (secret.agents === 'all') return 'All agents'
  const names = secret.agents.map(id => agents.find(agent => agent.id === id)?.name).filter((name): name is string => name !== undefined)
  return names.length === 0 ? 'No agents' : names.join(', ')
}

/** The owner's agents, bots and the built-in Agentry agent, for "Who may use it". With bots on, Ask Agentry is the Agentry bot. */
async function loadChoices(withBots: boolean): Promise<AgentChoice[]> {
  const [agents, bots] = await Promise.all([api.listAgents().catch(() => ({ data: [] })), withBots ? api.listBots().catch(() => ({ data: [] })) : Promise.resolve({ data: [] })])
  const out: AgentChoice[] = [{ id: 'agentry', name: withBots ? 'Agentry (agent)' : 'Ask Agentry' }]
  for (const agent of agents.data) if (!out.some(c => c.id === agent.id)) out.push({ id: agent.id, name: agent.name ?? agent.id })
  for (const bot of bots.data) if (!out.some(c => c.id === bot.id)) out.push({ id: bot.id, name: `${bot.name} (bot)` })
  return out
}

export function VaultPage() {
  const botsOn = useFeature('bots')
  const [secrets, setSecrets] = useState<VaultSecret[] | null>(null)
  const [enabled, setEnabled] = useState(true)
  const [failed, setFailed] = useState(false)
  const [source, setSource] = useState<VaultSource | null>(null)
  const [choices, setChoices] = useState<AgentChoice[]>([])
  const [editing, setEditing] = useState<VaultSecret | 'new' | null>(null)
  const [deleting, setDeleting] = useState<VaultSecret | null>(null)
  const [busy, setBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    api.listVaultSecrets().then(
      list => { if (live) { setSecrets(list.data); setEnabled(list.enabled) } },
      e => { if (isSignedOut(e)) goToLogin(); else if (live) setFailed(true) },
    )
    api.listVaultSources().then(list => { if (live) setSource((list.data ?? []).find(row => row.kind === 'bitwarden') ?? null) }, () => undefined)
    loadChoices(botsOn).then(list => { if (live) setChoices(list) }, () => undefined)
    return () => { live = false }
  }, [])

  function saved(secret: VaultSecret) {
    setSecrets(rows => [secret, ...(rows ?? []).filter(row => row.name !== secret.name)])
    setEditing(null)
  }

  async function remove() {
    if (deleting === null || busy) return
    setBusy(true)
    try {
      await api.deleteVaultSecret(deleting.name)
      setSecrets(rows => rows?.filter(row => row.name !== deleting.name) ?? null)
      setDeleting(null)
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setDeleteError('Could not delete the secret. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <VStack gap={4} padding={4} width="100%" maxWidth={720}>
      <HStack hAlign="between" vAlign="center" gap={2}>
        <VStack gap={1}>
          <Heading level={2}>Vault</Heading>
        </VStack>
        {enabled && <Button label="Add" icon={<Icon icon={PlusIcon} size="sm" />} variant="primary" onClick={() => setEditing('new')} />}
      </HStack>
      {failed && <Banner status="error" title="Could not load the Vault" description="Reload to try again." />}
      {!enabled && <Text type="supporting">This server can&apos;t store secrets yet. Ask the administrator to set AGENTRY_SECRETS_KEY.</Text>}
      {enabled && secrets !== null && secrets.length === 0 && (
        <Text type="supporting">No secrets yet.</Text>
      )}
      {enabled && secrets !== null && secrets.length > 0 && (
        <SettingList label="Secrets">
          {secrets.map(secret => (
            <SettingRow
              key={secret.name}
              title={secret.name}
              description={secret.kind === 'login'
                ? `Login · ${secret.site ?? ''} · ${secret.username ?? ''} · ${secret.note === null ? '' : `${secret.note} · `}${whoMayUse(secret, choices)}${secret.source === 'bitwarden' ? ' · From Bitwarden' : ''}`
                : `${secret.note === null ? '' : `${secret.note} · `}${whoMayUse(secret, choices)} · ${secret.source === 'bitwarden' ? 'From Bitwarden' : `•••• ${secret.last4}`}`}
              control={
                <HStack gap={1}>
                  <IconButton label={`Edit ${secret.name}`} tooltip="Edit" variant="ghost" size="sm" icon={<Icon icon={PencilSquareIcon} size="sm" />} onClick={() => setEditing(secret)} />
                  <IconButton label={`Delete ${secret.name}`} tooltip="Delete" variant="ghost" size="sm" icon={<Icon icon={TrashIcon} size="sm" />} onClick={() => { setDeleteError(null); setDeleting(secret) }} />
                </HStack>
              }
            />
          ))}
        </SettingList>
      )}
      {editing !== null && (
        <VaultSecretDialog secret={editing === 'new' ? null : editing} choices={choices} bitwarden={source?.connected === true} onClose={() => setEditing(null)} onSaved={saved} />
      )}
      {enabled && <VaultSources source={source} onChange={setSource} />}
      <AlertDialog
        isOpen={deleting !== null}
        onOpenChange={open => !open && setDeleting(null)}
        title="Delete secret?"
        description={deleteError ?? `Delete ${deleting?.name ?? ''}? Agents using it lose access from their next command.`}
        actionLabel="Delete"
        onAction={remove}
        isActionLoading={busy}
      />
    </VStack>
  )
}
