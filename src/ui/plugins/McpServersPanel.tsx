'use client'

/**
 * MCP server registry (owner-level): list, add (paste config), test, and add to an agent. Each tool opens in the Tools tab, where it can be tried.
 * Separate from Connectors (Composio apps). Registry servers can be attached to agents by id.
 */
import { Icon } from '@astryxdesign/core/Icon'
import { Banner } from '@astryxdesign/core/Banner'
import { Badge } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Card } from '@astryxdesign/core/Card'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { HStack } from '@astryxdesign/core/HStack'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Link } from '@astryxdesign/core/Link'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { ArrowPathIcon, ChevronDownIcon, ChevronUpIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import { useEffect, useMemo, useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import type { OAIAgent, McpHttpTransport, McpServer, McpServerCreateInput, McpStdioTransport, McpTestResult, VaultSecret } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { needsVault, parseMcpPaste, type PastedSecret, type PastedServer } from '@/mcp/paste'
import { FormDialog } from '@/ui/shared/FormDialog'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { useSectionHref } from '@/ui/shell/section-href'

type Field = { kind: 'header' | 'env'; secret: PastedSecret; key: string }

function fieldsOf(server: PastedServer): Field[] {
  return [
    ...server.headers.map((secret) => ({ kind: 'header' as const, secret, key: `h:${secret.name}` })),
    ...server.env.map((secret) => ({ kind: 'env' as const, secret, key: `e:${secret.name}` })),
  ]
}

/** A Vault name for a pasted key: capital letters, digits and _, starting with a letter, which is all the Vault accepts. */
function vaultNameOf(f: Field, server: string): string {
  const upper = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  const name = f.secret.variable !== undefined ? upper(f.secret.variable) : upper(`${server}_${f.secret.name}`)
  return (/^[A-Z]/.test(name) ? name : `MCP_${name}`).slice(0, 64)
}

function valueOf(f: Field, values: Record<string, string>): string {
  return f.secret.gap ? (values[f.key] ?? '') : f.secret.value
}

function buildTransport(server: PastedServer, fields: Field[], values: Record<string, string>, refs: Record<string, string>): McpHttpTransport | McpStdioTransport {
  const resolve = (f: Field) => {
    const ref = refs[f.key]
    const raw = ref ? `{{vault.${ref}}}` : valueOf(f, values)
    return f.secret.gap ? `${f.secret.before ?? ''}${raw}${f.secret.after ?? ''}` : raw
  }
  if (server.transport === 'http') {
    const headers: Record<string, string> = {}
    for (const f of fields.filter((x) => x.kind === 'header')) headers[f.secret.name] = resolve(f)
    return { type: 'http', server_url: server.url, ...(Object.keys(headers).length > 0 ? { headers } : {}) }
  }
  const env: Record<string, string> = {}
  for (const f of fields.filter((x) => x.kind === 'env')) env[f.secret.name] = resolve(f)
  return { type: 'stdio', command: server.command, ...(server.args.length > 0 ? { args: server.args } : {}), ...(Object.keys(env).length > 0 ? { env } : {}) }
}

const PASTE_ERRORS: Record<string, string> = {
  not_recognized: 'Paste an MCP URL, a claude mcp add line, an npx/uvx/docker command, or a JSON config.',
  bad_json: 'That JSON could not be read.',
  incomplete: 'That config is missing the server address or command.',
}

export function McpServersPanel() {
  const [servers, setServers] = useState<McpServer[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [deleting, setDeleting] = useState<McpServer | null>(null)
  const [agents, setAgents] = useState<OAIAgent[]>([])

  useEffect(() => {
    // Without the list the servers still work; only "Add to agent" is missing.
    api.listAgents().then((res) => setAgents(res.data.filter((a) => !a.built_in)), () => {})
  }, [])

  async function attach(serverId: string, agentId: string) {
    setError(null)
    try {
      const agent = await api.getAgent(agentId)
      await api.updateAgent(agentId, { mcp_servers: [...new Set([...(agent.mcp_servers ?? []), serverId])] })
      await refresh()
    } catch (e) {
      if (isSignedOut(e)) { goToLogin(); return }
      setError(e instanceof Error ? e.message : 'Could not add the server to the agent.')
    }
  }

  async function refresh() {
    try {
      const res = await api.listMcpServers()
      setServers(res.data)
      setError(null)
    } catch (e) {
      if (isSignedOut(e)) { goToLogin(); return }
      setError(e instanceof Error ? e.message : 'Could not load MCP servers.')
    }
  }

  useEffect(() => { void refresh() }, [])

  async function remove(id: string) {
    setBusy(id)
    try { await api.deleteMcpServer(id); await refresh() }
    catch (e) { if (isSignedOut(e)) { goToLogin(); return }; setError(e instanceof Error ? e.message : 'Could not delete server.') }
    finally { setBusy(null) }
  }

  return (
    <VStack gap={4}>
      <HStack gap={3} vAlign="center" wrap="wrap">
        <Text weight="medium">MCP servers</Text>
        <StackItem size="fill" />
        <Button label="Add MCP server" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => setShowAdd(true)} />
      </HStack>
      {error && <Banner status="error" title={error} />}
      {servers === null && !error && <Text type="supporting" color="secondary">Loading MCP servers…</Text>}
      {servers !== null && servers.length === 0 && (
        <Card padding={5}>
          <VStack gap={2}>
            <Text weight="medium">No MCP servers yet</Text>
            <Text type="supporting" color="secondary">Add one by pasting a URL, a <code>claude mcp add</code> line, an npx/uvx/docker command, or JSON.</Text>
          </VStack>
        </Card>
      )}
      {servers?.map((server) => (
        <McpServerCard
          key={server.id}
          server={server}
          open={openId === server.id}
          busy={busy === server.id}
          onToggle={() => setOpenId((v) => v === server.id ? null : server.id)}
          onRefresh={refresh}
          agents={agents.filter((a) => !server.used_by.some((u) => u.id === a.id))}
          onAttach={(agentId) => void attach(server.id, agentId)}
          onDelete={() => setDeleting(server)}
        />
      ))}
      <AlertDialog
        isOpen={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete MCP server?"
        description={deleting === null ? '' : deleting.used_by.length === 0 ? `Delete ${deleting.server_label}.` : `Delete ${deleting.server_label}. It is removed from ${deleting.used_by.map((u) => u.name).join(', ')}.`}
        actionLabel="Delete"
        onAction={() => { if (deleting) void remove(deleting.id); setDeleting(null) }}
      />
      {showAdd && <AddRegistryMcpDialog onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); void refresh() }} />}
    </VStack>
  )
}

function transportSummary(server: McpServer): string {
  const t = server.transport
  if (t.type === 'http') return t.server_url
  return [t.command, ...(t.args ?? [])].join(' ')
}

function McpServerCard({ server, open, busy, agents, onAttach, onToggle, onRefresh, onDelete }: { server: McpServer; open: boolean; busy: boolean; agents: OAIAgent[]; onAttach: (agentId: string) => void; onToggle: () => void; onRefresh: () => Promise<void>; onDelete: () => void }) {
  const [testing, setTesting] = useState(false)
  const [testError, setTestError] = useState<string | null>(null)
  const [tools, setTools] = useState(server.tools ?? [])
  const href = useSectionHref()

  useEffect(() => { setTools(server.tools ?? []) }, [server.tools])

  async function test() {
    setTesting(true); setTestError(null)
    try {
      const res = await api.testMcpServerById(server.id)
      if (res.ok) { setTools(res.tools.map((t) => ({ name: t.name, description: t.description ?? null, tokens: null }))) }
      else setTestError(res.error.message)
      await onRefresh()
    } catch (e) {
      if (isSignedOut(e)) { goToLogin(); return }
      setTestError(e instanceof Error ? e.message : 'Test failed.')
    } finally { setTesting(false) }
  }

  return (
    <Card padding={4}>
      <VStack gap={3}>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <VStack gap={0}>
            <HStack gap={2} vAlign="center">
              <Text weight="medium">{server.server_label}</Text>
              <Badge label={server.transport.type} variant="neutral" />
              {server.addon_id !== undefined && <Badge label={server.off ? 'Add-on, off' : 'Add-on'} variant="neutral" />}
              {server.last_test ? <Badge label={server.last_test.ok ? `ok · ${server.last_test.tools_count} tools` : 'error'} variant={server.last_test.ok ? 'neutral' : 'neutral'} /> : <Badge label="not tested" variant="neutral" />}
            </HStack>
            <Text type="supporting" color="secondary" maxLines={1}>{transportSummary(server)}</Text>
          </VStack>
          <StackItem size="fill" />
          {agents.length > 0 && <DropdownMenu button={{ label: 'Add to agent', size: 'sm', variant: 'secondary' }} items={agents.map((a) => ({ label: a.name ?? a.id, onClick: () => onAttach(a.id) }))} />}
          <Button label={testing ? 'Testing…' : 'Test'} size="sm" variant="secondary" isLoading={testing} onClick={() => void test()} />
          <IconButton label={open ? 'Hide' : 'Show'} size="sm" variant="ghost" icon={open ? <ChevronUpIcon /> : <ChevronDownIcon />} onClick={onToggle} />
          {server.addon_id === undefined && <IconButton label="Delete" size="sm" variant="ghost" icon={<TrashIcon />} isLoading={busy} onClick={onDelete} />}
        </HStack>

        {server.description && <Text type="supporting" color="secondary">{server.description}</Text>}
        <HStack gap={2} wrap="wrap">
          <Text type="supporting" color="secondary">Used by: {server.used_by.length === 0 ? 'no agents yet' : server.used_by.map((u) => u.name).join(', ')}</Text>
        </HStack>
        {server.last_test && !server.last_test.ok && server.last_test.error && <Banner status="error" title={server.last_test.error.message} />}
        {testError && <Banner status="error" title={testError} />}

        {open && (
          <VStack gap={3}>
            <SettingList label="Discovered tools">
              <SettingRow>
                <VStack gap={2}>
                  {tools.length === 0 && <Text type="supporting" color="secondary">No tools discovered yet. Click Test to connect and list tools.</Text>}
                  {tools.map((t) => (
                    <HStack key={t.name} gap={2} vAlign="start">
                      <Link href={href(`/plugins?tab=tools&tool=${encodeURIComponent(`mcp:${server.id}:${t.name}`)}`)}>{t.name}</Link>
                      <Text type="supporting" color="secondary">{t.description ?? ''}</Text>
                    </HStack>
                  ))}
                </VStack>
              </SettingRow>
            </SettingList>

          </VStack>
        )}
      </VStack>
    </Card>
  )
}

function AddRegistryMcpDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState('')
  const [settled, setSettled] = useState('')
  const [name, setName] = useState('')
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<McpTestResult | null>(null)

  const parsed = useMemo(() => { const t = settled.trim(); return t === '' ? null : parseMcpPaste(t) }, [settled])
  const count = parsed?.ok ? parsed.servers.length : 0
  const server: PastedServer | null = parsed?.ok && count === 1 ? (parsed.servers[0] ?? null) : null
  const fields = useMemo(() => server ? fieldsOf(server) : [], [server])
  const vaultFields = fields.filter((f) => needsVault(f.kind, f.secret))

  useEffect(() => { if (server && !name) setName(server.name) }, [server, name])

  function change(v: string) { setText(v); setTestResult(null); setError(null) }
  function blur() { setSettled(text) }

  function builtTransport(): McpHttpTransport | McpStdioTransport | null {
    if (!server) return null
    // for vault fields, use the typed value directly for test; for create we'll store secrets
    const refs: Record<string, string> = {}
    return buildTransport(server, fields, values, refs)
  }

  async function test() {
    const transport = builtTransport()
    if (!transport) return
    // fill gaps: require values
    for (const f of vaultFields) { if (valueOf(f, values).trim() === '') { setError(`Value for ${f.secret.variable ?? f.secret.name} is required.`); return } }
    setTesting(true); setError(null); setTestResult(null)
    try {
      const res = await api.testMcpServer(transport)
      setTestResult(res)
      if (!res.ok) setError(res.error.message)
    } catch (e) {
      if (isSignedOut(e)) { goToLogin(); return }
      setError(e instanceof Error ? e.message : 'Test failed.')
    } finally { setTesting(false) }
  }

  async function save() {
    if (!server) return
    const label = (name || server.name).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/^-+|-+$/g, '')
    if (!label) { setError('Name is required.'); return }
    for (const f of vaultFields) { if (valueOf(f, values).trim() === '') { setError(`Value for ${f.secret.variable ?? f.secret.name} is required.`); return } }
    setBusy(true); setError(null)
    try {
      // store secrets in vault where needed, then reference them
      const refs: Record<string, string> = {}
      if (vaultFields.length > 0) {
        let existing: VaultSecret[] = []
        try { existing = (await api.listVaultSecrets()).data } catch { existing = [] }
        const taken = new Set(existing.map((s) => s.name))
        for (const f of vaultFields) {
          const raw = valueOf(f, values)
          // don't store plain non-gap values that don't need vault? needsVault already filtered
          let vname = vaultNameOf(f, label)
          for (let n = 2; taken.has(vname); n++) vname = `${vaultNameOf(f, label).slice(0, 60)}_${String(n)}`
          await api.saveVaultSecret(vname, { kind: 'value', value: raw })
          taken.add(vname)
          refs[f.key] = vname
        }
      }
      const transport = buildTransport(server, fields, values, refs)
      const input: McpServerCreateInput = { server_label: label, transport }
      await api.createMcpServer(input)
      onSaved()
    } catch (e) {
      if (isSignedOut(e)) { goToLogin(); return }
      setError(e instanceof Error ? e.message : 'Could not save MCP server.')
    } finally { setBusy(false) }
  }

  const canSave = !!server && !!(name || server?.name)
  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title="Add MCP server"
      width={600}
      action={{ label: 'Add server', isLoading: busy, isDisabled: !canSave }}
      isBusy={busy}
      onSubmit={(e) => { e.preventDefault(); void save() }}
    >
      <VStack gap={4}>
        <TextArea
          label="Paste it here"
          rows={5}
          value={text}
          onChange={change}
          onBlur={blur}
          placeholder={'https://mcp.example.com/mcp\nclaude mcp add --transport http example https://mcp.example.com/mcp -H "Authorization: Bearer YOUR_TOKEN"\nnpx -y fake-example-mcp'}
          {...(parsed && !parsed.ok && settled === text ? { status: { type: 'error' as const, message: PASTE_ERRORS[parsed.error] ?? 'Could not read that config.' } } : {})}
        />
        {count > 1 && <Banner status="error" title={`This has ${String(count)} servers. Paste one at a time.`} />}
        {server && (
          <SettingList label="Server">
            <SettingRow>
              <VStack gap={3}>
                <TextInput label="Name" value={name} onChange={(v) => setName(v.toLowerCase().replace(/[^a-z0-9_-]/g, '-'))} />
                <VStack gap={0.5}>
                  <Text type="supporting" color="secondary">Connects to</Text>
                  <Text>{server.transport === 'http' ? server.url : [server.command, ...server.args].join(' ')}</Text>
                  {server.transport === 'stdio' && <Text type="supporting" color="secondary">Runs on the Agentry server with its permissions.</Text>}
                  {server.note && <Text type="supporting" color="secondary">{server.note}</Text>}
                </VStack>
                {vaultFields.map((f) => (
                  <TextInput
                    key={f.key}
                    label={`Value for ${f.secret.variable ?? f.secret.name}${f.kind === 'header' ? ' (header)' : ' (env)'}`}
                    type="password"
                    value={values[f.key] ?? ''}
                    onChange={(v) => setValues((prev) => ({ ...prev, [f.key]: v }))}
                    {...(f.secret.gap && (f.secret.before || f.secret.after) ? { description: `Sent as: ${f.secret.before ?? ''}<your value>${f.secret.after ?? ''}` } : { description: 'Stored in the Vault and referenced by the server.' })}
                  />
                ))}
                {fields.filter((f) => !needsVault(f.kind, f.secret)).map((f) => (
                  <Text key={f.key} type="supporting" color="secondary">{f.secret.name} = {valueOf(f, values)} (kept as written)</Text>
                ))}
                <HStack gap={2} vAlign="center">
                  <Button label={testing ? 'Testing…' : 'Test connection'} size="sm" variant="secondary" isLoading={testing} onClick={() => void test()} />
                  {testResult?.ok && <Text type="supporting" color="secondary">Connected. {testResult.tools.length} tool{testResult.tools.length === 1 ? '' : 's'} found.</Text>}
                </HStack>
                {testResult?.ok && testResult.tools.length > 0 && (
                  <VStack gap={1}>
                    {testResult.tools.slice(0, 8).map((t) => <Text key={t.name} type="supporting" color="secondary">• {t.name}{t.description ? ` — ${t.description}` : ''}</Text>)}
                    {testResult.tools.length > 8 && <Text type="supporting" color="secondary">…and {testResult.tools.length - 8} more</Text>}
                  </VStack>
                )}
              </VStack>
            </SettingRow>
          </SettingList>
        )}
        {error && <Banner status="error" title={error} />}
      </VStack>
    </FormDialog>
  )
}
