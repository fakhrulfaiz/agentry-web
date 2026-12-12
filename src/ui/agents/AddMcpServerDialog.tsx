'use client'

/**
 * Add an MCP server to a saved agent by pasting: a URL, a `claude mcp add` line, an npx/uvx/docker command or JSON.
 * Secret-looking values and every gap go to the Vault and the agent stores a `{{vault.NAME}}` reference instead.
 */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { HStack } from '@astryxdesign/core/HStack'
import { StackItem } from '@astryxdesign/core/Layout'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { useEffect, useMemo, useState } from 'react'
import { api, isSignedOut } from '@/api/client'
import type { McpHttpTransport, McpStdioTransport, McpTestResult, OAIAgent, VaultSecret } from '@/api/types'
import { goToLogin } from '@/chat/use-conversation'
import { needsVault, parseMcpPaste, type PastedSecret, type PastedServer } from '@/mcp/paste'
import { FormDialog } from '@/ui/shared/FormDialog'
import { SettingList, SettingRow } from '@/ui/shared/SettingList'
import { fetchCatalog, fetchMcpManifest, readRegistrySources, type CatalogEntry, type McpManifest } from '@/registry/catalog'

const VAULT_NAME = /^[A-Z][A-Z0-9_]{0,63}$/
const NONE = '__new__'

const PASTE_ERRORS = {
  not_recognized: 'Not recognised. Paste a URL, a claude mcp add line, an npx, uvx or docker command, or JSON.',
  bad_json: 'That JSON could not be read. Check for a missing bracket or quote.',
  incomplete: 'This is missing a URL or a command to run.',
} as const

const TEST_ERRORS: Record<string, string> = {
  unauthorized: 'Sign-in refused',
  not_found: 'Not found at that address',
  unreachable: 'Could not reach the server',
  timeout: 'Timed out',
  command_failed: 'The command stopped',
  invalid: 'Not a valid MCP server',
}

function upperSnake(raw: string): string {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  return (/^[A-Z]/.test(s) ? s : `MCP_${s}`).slice(0, 64)
}

interface Field { key: string; kind: 'header' | 'env'; secret: PastedSecret }

function fieldsOf(server: PastedServer, i: number): Field[] {
  return [
    ...server.headers.map((secret) => ({ key: `${i}:h:${secret.name}`, kind: 'header' as const, secret })),
    ...server.env.map((secret) => ({ key: `${i}:e:${secret.name}`, kind: 'env' as const, secret })),
  ]
}

/** The text a value stands for: the person's part kept, the pasted prefix and suffix around it. */
function wrap(secret: PastedSecret, inner: string): string {
  return secret.gap ? `${secret.before ?? ''}${inner}${secret.after ?? ''}` : inner
}

function manifestToPaste(entry: CatalogEntry, manifest: McpManifest): string {
  const name = (entry.name || entry.id).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'server'
  if (manifest.transport === 'http' || manifest.transport === 'sse' || manifest.url) {
    const server: Record<string, unknown> = { type: manifest.transport === 'sse' ? 'sse' : 'http', url: manifest.url ?? '' }
    const headers = manifest.headers && Object.keys(manifest.headers).length > 0 ? manifest.headers : undefined
    if (headers) server.headers = headers
    return JSON.stringify({ mcpServers: { [name]: server } }, null, 2)
  }
  const env = manifest.env && Object.keys(manifest.env).length > 0
    ? Object.fromEntries(Object.entries(manifest.env).map(([k, v]) => [k, v && v !== '' ? v : `YOUR_${k.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`]))
    : undefined
  const server: Record<string, unknown> = { command: manifest.command ?? '', ...(manifest.args?.length ? { args: manifest.args } : {}), ...(env ? { env } : {}) }
  return JSON.stringify({ mcpServers: { [name]: server } }, null, 2)
}

export function AddMcpServerDialog({ agentId, usedLabels, onClose, onAdded }: {
  agentId: string
  /** Server labels already on the agent. */
  usedLabels: readonly string[]
  onClose(): void
  /** The agent after a server was added. */
  onAdded(agent: OAIAgent): void
}) {
  const [text, setText] = useState('')
  const [names, setNames] = useState<Record<number, string>>({})
  const [values, setValues] = useState<Record<string, string>>({})
  const [vaultNames, setVaultNames] = useState<Record<string, string>>({})
  const [picks, setPicks] = useState<Record<string, string>>({})
  const [existing, setExisting] = useState<VaultSecret[]>([])
  const [tests, setTests] = useState<Record<number, McpTestResult | 'testing'>>({})
  const [shown, setShown] = useState<Record<number, boolean>>({})
  const [done, setDone] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [settled, setSettled] = useState('')
  const [catalog, setCatalog] = useState<CatalogEntry[] | null>(null)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [catalogQuery, setCatalogQuery] = useState('')
  const [loadingManifest, setLoadingManifest] = useState<string | null>(null)
  const [showCatalog, setShowCatalog] = useState(false)

  useEffect(() => {
    const t = window.setTimeout(() => setSettled(text), 400)
    return () => window.clearTimeout(t)
  }, [text])

  useEffect(() => {
    api.listVaultSecrets().then((list) => setExisting(list.data.filter((s) => s.kind === 'value')), () => undefined)
  }, [])

  useEffect(() => {
    if (!showCatalog || catalog !== null) return
    let alive = true
    void fetchCatalog().then((all) => { if (alive) setCatalog(all.filter((e) => e.kind === 'mcp')) })
      .catch((e) => { if (alive) setCatalogError(e instanceof Error ? e.message : 'Could not load catalog.') })
    return () => { alive = false }
  }, [showCatalog, catalog])

  const parsed = useMemo(() => (text.trim() === '' ? null : parseMcpPaste(text)), [text])
  const servers = parsed?.ok ? parsed.servers : []

  /** A paste edit keeps what was typed for every server (matched by name) and field; only entries whose key disappeared go. */
  function change(next: string) {
    const after = next.trim() === '' ? null : parseMcpPaste(next)
    const nextServers = after?.ok ? after.servers : []
    const moved = new Map<number, number>()
    servers.forEach((old, i) => {
      const j = nextServers.findIndex((s, k) => s.name === old.name && ![...moved.values()].includes(k))
      if (j >= 0) moved.set(i, j)
    })
    const liveKeys = new Set(nextServers.flatMap((s, j) => fieldsOf(s, j).map((f) => f.key)))
    const rekey = (map: Record<string, string>) => {
      const out: Record<string, string> = {}
      for (const [key, value] of Object.entries(map)) {
        const sep = key.indexOf(':')
        const j = moved.get(Number(key.slice(0, sep)))
        if (j !== undefined && liveKeys.has(`${String(j)}${key.slice(sep)}`)) out[`${String(j)}${key.slice(sep)}`] = value
      }
      return out
    }
    const byIndex = <T,>(map: Record<number, T>) => Object.fromEntries(Object.entries(map).flatMap(([i, v]) => (moved.has(Number(i)) ? [[moved.get(Number(i)), v]] : [])))
    setText(next)
    setNames(byIndex(names))
    setValues(rekey(values))
    setVaultNames(rekey(vaultNames))
    setPicks(rekey(picks))
    setTests(byIndex(tests))
    setShown(byIndex(shown))
    setDone(new Set([...done].flatMap((i) => (moved.has(i) ? [moved.get(i) as number] : []))))
    setError(null)
  }

  const nameOf = (i: number) => names[i] ?? servers[i]?.name ?? ''
  const valueOf = (f: Field) => values[f.key] ?? f.secret.value
  const vaultNameOf = (f: Field, i: number) =>
    vaultNames[f.key] ?? (f.secret.variable !== undefined && VAULT_NAME.test(f.secret.variable.toUpperCase()) ? f.secret.variable.toUpperCase() : upperSnake(`${nameOf(i)}_${f.secret.name}`))
  const picked = (f: Field) => (picks[f.key] ?? NONE) !== NONE
  const filled = (f: Field) => !needsVault(f.kind, f.secret) || picked(f) || valueOf(f).trim() !== ''

  const allFields = servers.map(fieldsOf)
  const newNames = allFields.flatMap((fields, i) => (done.has(i) ? [] : fields.filter((f) => needsVault(f.kind, f.secret) && !picked(f)).map((f) => vaultNameOf(f, i))))
  const labelProblem = (i: number): string | undefined => {
    const n = nameOf(i)
    if (!/^[a-z0-9_-]{1,32}$/.test(n)) return 'Use lowercase letters, digits, - and _ (up to 32)'
    if (usedLabels.includes(n) && !done.has(i)) return 'This agent already has a server with that name'
    if (servers.some((_, j) => j !== i && nameOf(j) === n)) return 'Two servers share this name'
    return undefined
  }
  const vaultProblem = (f: Field, i: number): string | undefined => {
    if (!needsVault(f.kind, f.secret) || picked(f)) return undefined
    const n = vaultNameOf(f, i)
    if (!VAULT_NAME.test(n)) return 'Use capital letters, digits and _, starting with a letter'
    if (existing.some((s) => s.name === n)) return 'Already in the Vault: pick it in the list above.'
    if (newNames.filter((x) => x === n).length > 1) return 'Used twice here'
    return undefined
  }
  const complete = servers.length > 0 && allFields.every((fields, i) => labelProblem(i) === undefined && fields.every((f) => filled(f) && vaultProblem(f, i) === undefined))
  const missing = (fields: Field[]) => fields.find((f) => !filled(f))
  const missingText = (f: Field) => `Enter a value for ${f.secret.variable ?? f.secret.name}`
  const addReason = ((): string | undefined => {
    if (complete || servers.length === 0) return undefined
    for (let i = 0; i < servers.length; i += 1) {
      const lp = labelProblem(i)
      if (lp !== undefined) return `${nameOf(i)}: ${lp}`
      const m = missing(allFields[i])
      if (m) return missingText(m)
      for (const f of allFields[i]) { const vp = vaultProblem(f, i); if (vp !== undefined) return vp }
    }
    return undefined
  })()

  /** Plain values (for Test connection) or `{{vault.NAME}}` references (to save). */
  function transportOf(i: number, mode: 'plain' | 'ref'): McpHttpTransport | McpStdioTransport {
    const server = servers[i]
    const map = (fields: Field[]) => {
      const out: Record<string, string> = {}
      for (const f of fields) {
        const vault = needsVault(f.kind, f.secret)
        const ref = picked(f) ? picks[f.key] : vaultNameOf(f, i)
        out[f.secret.name] = vault && (mode === 'ref' || picked(f)) ? wrap(f.secret, `{{vault.${ref}}}`) : wrap(f.secret, valueOf(f))
      }
      return out
    }
    const fields = allFields[i]
    const headers = map(fields.filter((f) => f.kind === 'header'))
    const env = map(fields.filter((f) => f.kind === 'env'))
    if (server.transport === 'http') return { type: 'http', server_url: server.url, ...(Object.keys(headers).length > 0 ? { headers } : {}) }
    return { type: 'stdio', command: server.command, ...(server.args.length > 0 ? { args: server.args } : {}), ...(Object.keys(env).length > 0 ? { env } : {}) }
  }

  async function test(i: number) {
    setTests((t) => ({ ...t, [i]: 'testing' }))
    try {
      const result = await api.testMcpServer(transportOf(i, 'plain'), agentId)
      setTests((t) => ({ ...t, [i]: result }))
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setTests((t) => ({ ...t, [i]: { ok: false, error: { code: 'unreachable', message: e instanceof Error && e.message ? e.message : 'The test could not run. Try again.' } } }))
    }
  }

  async function add() {
    if (!complete || busy) return
    setBusy(true)
    setError(null)
    try {
      for (let i = 0; i < servers.length; i += 1) {
        if (done.has(i)) continue
        for (const f of allFields[i]) {
          if (!needsVault(f.kind, f.secret)) continue
          if (picked(f)) {
            const found = existing.find((s) => s.name === picks[f.key])
            if (found && found.agents !== 'all' && !found.agents.includes(agentId)) await api.saveVaultSecret(found.name, { agents: [...found.agents, agentId] })
          } else {
            await api.saveVaultSecret(vaultNameOf(f, i), { value: valueOf(f), agents: [agentId], note: `For the ${nameOf(i)} MCP server` })
          }
        }
        const agent = await api.addMcpServer(agentId, { server_label: nameOf(i), transport: transportOf(i, 'ref') })
        setDone((d) => new Set(d).add(i))
        onAdded(agent)
      }
      onClose()
    } catch (e) {
      if (isSignedOut(e)) return goToLogin()
      setError(e instanceof Error && e.message ? e.message : 'Could not add the server. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const options = [{ value: NONE, label: 'Enter it now' }, ...existing.map((s) => ({ value: s.name, label: s.name }))]
  const catalogItems = (catalog ?? []).filter((e) => {
    const q = catalogQuery.trim().toLowerCase()
    if (!q) return true
    return [e.name, e.description, ...(e.tags ?? [])].some((v) => v.toLowerCase().includes(q))
  })

  async function pickCatalog(entry: CatalogEntry) {
    setLoadingManifest(entry.id)
    setCatalogError(null)
    try {
      const manifest = await fetchMcpManifest(entry)
      change(manifestToPaste(entry, manifest))
      setShowCatalog(false)
    } catch (e) {
      setCatalogError(e instanceof Error ? e.message : 'Could not load this server.')
    } finally {
      setLoadingManifest(null)
    }
  }

  return (
    <FormDialog
      isOpen
      onClose={onClose}
      title="Add MCP server"
      width={560}
      note={addReason ?? undefined}
      action={{ label: servers.length > 1 ? `Add ${servers.length} servers` : 'Add', isLoading: busy, isDisabled: !complete }}
      isBusy={busy}
      onSubmit={(event) => { event.preventDefault(); void add() }}
    >
      <VStack gap={4}>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Text type="supporting" color="secondary">Paste a config below, or pick a known MCP server.</Text>
          <Button label={showCatalog ? 'Hide catalog' : 'Browse catalog'} size="sm" variant="ghost" onClick={() => setShowCatalog((v) => !v)} />
        </HStack>
        {showCatalog && (
          <SettingList label="MCP catalog">
            <SettingRow>
              <VStack gap={3}>
                <TextInput label="Search catalog" placeholder="Search MCP servers" value={catalogQuery} onChange={setCatalogQuery} />
                {catalogError && <Banner status="error" title={catalogError} />}
                {catalog === null && !catalogError && <Text type="supporting" color="secondary">Loading catalog…</Text>}
                {catalog !== null && readRegistrySources().length === 0 && <Text type="supporting" color="secondary">No registries added. Add a registry index URL in Plugins → Skills → Discover.</Text>}
                {catalog !== null && readRegistrySources().length > 0 && catalogItems.length === 0 && <Text type="supporting" color="secondary">No matching servers.</Text>}
                {catalogItems.slice(0, 12).map((entry) => (
                  <HStack key={entry.id} gap={2} vAlign="center">
                    <VStack gap={0}>
                      <Text>{entry.name}</Text>
                      <Text type="supporting" color="secondary" maxLines={2}>{entry.description}</Text>
                    </VStack>
                    <StackItem size="fill" />
                    <Button label="Use" size="sm" variant="secondary" isLoading={loadingManifest === entry.id} isDisabled={loadingManifest !== null} onClick={() => void pickCatalog(entry)} />
                  </HStack>
                ))}
                {catalogItems.length > 12 && <Text type="supporting" color="secondary">Showing first 12 results. Refine your search.</Text>}
              </VStack>
            </SettingRow>
          </SettingList>
        )}
        <TextArea
          label="Paste it here"
          rows={5}
          value={text}
          onChange={change}
          onBlur={() => setSettled(text)}
          placeholder={'https://mcp.example.com/mcp\nclaude mcp add --transport http example https://mcp.example.com/mcp -H "Authorization: Bearer YOUR_TOKEN"\nnpx -y fake-example-mcp'}
          {...(parsed && !parsed.ok && settled === text ? { status: { type: 'error' as const, message: PASTE_ERRORS[parsed.error] } } : {})}
        />
        {servers.map((server, i) => {
          const fields = allFields[i]
          const result = tests[i]
          return (
            <SettingList key={`${i}:${server.name}`} label={`Server ${nameOf(i)}`}>
              <SettingRow>
                <VStack gap={3}>
                  <TextInput
                    label="Name"
                    value={nameOf(i)}
                    onChange={(v) => setNames((n) => ({ ...n, [i]: v.toLowerCase().replace(/[^a-z0-9_-]/g, '-') }))}
                    {...(labelProblem(i) === undefined ? {} : { status: { type: 'error' as const, message: labelProblem(i) } })}
                  />
                  <VStack gap={0.5}>
                    <Text type="supporting" color="secondary">Connects to</Text>
                    <Text>{server.transport === 'http' ? server.url : [server.command, ...server.args].join(' ')}</Text>
                    {server.transport === 'stdio' && <Text type="supporting" color="secondary">Runs on the Agentry server with its permissions.</Text>}
                    {server.note && <Text type="supporting" color="secondary">{server.note}</Text>}
                  </VStack>
                  {fields.map((f) => {
                    const vault = needsVault(f.kind, f.secret)
                    if (!vault) {
                      return <Text key={f.key} type="supporting" color="secondary">{f.secret.name} = {valueOf(f)} (kept as written)</Text>
                    }
                    return (
                      <VStack key={f.key} gap={2}>
                        <Selector
                          label={`Where the key comes from (${f.kind === 'header' ? `${f.secret.name} header` : `${f.secret.name} variable`})`}
                          size="sm"
                          options={options}
                          value={picks[f.key] ?? NONE}
                          onChange={(v) => setPicks((p) => ({ ...p, [f.key]: v ?? NONE }))}
                        />
                        {!picked(f) && (
                          <>
                            <TextInput
                              label={`Value for ${f.secret.variable ?? f.secret.name}`}
                              {...(f.secret.gap && (f.secret.before || f.secret.after) ? { description: `Sent as: ${f.secret.before ?? ''}<your value>${f.secret.after ?? ''}` } : {})}
                              type="password"
                              value={valueOf(f)}
                              onChange={(v) => setValues((x) => ({ ...x, [f.key]: v }))}
                            />
                            <TextInput
                              label="Vault name"
                              size="sm"
                              value={vaultNameOf(f, i)}
                              onChange={(v) => setVaultNames((x) => ({ ...x, [f.key]: v.toUpperCase().replace(/[\s-]+/g, '_') }))}
                              {...(vaultProblem(f, i) === undefined ? {} : { status: { type: 'error' as const, message: vaultProblem(f, i) } })}
                            />
                          </>
                        )}
                      </VStack>
                    )
                  })}
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Button label="Test connection" size="sm" variant="secondary" aria-describedby={missing(fields) ? `mcp-test-why-${String(i)}` : undefined} isDisabled={missing(fields) !== undefined || result === 'testing'} isLoading={result === 'testing'} onClick={() => void test(i)} />
                    {missing(fields) !== undefined && <Text id={`mcp-test-why-${String(i)}`} type="supporting" color="secondary">{missingText(missing(fields) as Field)}</Text>}
                    {result !== undefined && result !== 'testing' && result.ok && (
                      <>
                        <Text role="status">Connected: {result.tools.length} {result.tools.length === 1 ? 'tool' : 'tools'}</Text>
                        {result.tools.length > 0 && <Button label={shown[i] ? 'Hide names' : 'Show names'} size="sm" variant="ghost" onClick={() => setShown((s) => ({ ...s, [i]: !s[i] }))} />}
                      </>
                    )}
                  </HStack>
                  {result !== undefined && result !== 'testing' && result.ok && shown[i] && <Text type="supporting" color="secondary">{result.tools.map((t) => t.name).join(', ')}</Text>}
                  {result !== undefined && result !== 'testing' && !result.ok && (
                    <Banner
                      status="error"
                      title={TEST_ERRORS[result.error.code] ?? 'Could not connect'}
                      description={result.error.code === 'unauthorized' ? `Check the ${result.error.header ?? 'Authorization'} header. ${result.error.message}` : result.error.message}
                    />
                  )}
                </VStack>
              </SettingRow>
            </SettingList>
          )
        })}
        {error !== null && <Banner status="error" title="Not added" description={error} />}
      </VStack>
    </FormDialog>
  )
}
