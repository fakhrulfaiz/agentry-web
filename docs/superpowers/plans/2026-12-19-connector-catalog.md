# Connector catalog (Composio + MCP in one list) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Plugins → Connectors tab lists Connected apps, a curated set of MCP servers, and the Composio long tail in one searchable directory (layout B), with a Connect dialog that offers Composio or MCP.

**Architecture:** Pure merge logic in `src/connectors/` (tested), a small hook that reads the owner's MCP registry, and a reworked `ConnectorDirectory` UI. No API change: the registry routes (`/agents/mcp_servers`) and `api` client methods (`listMcpServers`, `createMcpServer`, `testMcpServerById`, `deleteMcpServer`) already exist.

**Tech Stack:** Next.js App Router, astryx 0.7.17, StyleX 0.19.1, Vitest (jsdom for components).

**Spec:** `docs/superpowers/specs/2026-12-19-connector-catalog-design.md`

## Global Constraints

- Layout B: sections in this order: Connected, MCP servers, More apps through Composio (collapsed to about 12 with "Show all").
- One entry per app; one search box over every section; with a query typed, results are one list with a source tag each.
- Connect dialog: Composio preselected; an app with only one way skips the choice.
- Registry stores headers/env with `{{vault.NAME}}` references; the browser never holds a credential beyond typing it into the Vault flow (pattern: `AddRegistryMcpDialog` in `src/ui/plugins/McpServersPanel.tsx`).
- A registry server is the MCP connection of a catalog entry when `server_label === entry.id`.
- No web-reaching MCP servers (search, fetch, browser) in the curated set; each entry verified against the vendor's own docs, drop what cannot be confirmed; at most 8 to start; nothing copied from OpenBot.
- astryx components and tokens only; StyleX for layout glue; no raw hex or px, no `className`/`style`; flat at rest, one signal blue, no cards inside cards, 44px touch targets (DESIGN.md).
- Reuse `IconTile`/`AppLogo`, `EntityCard`/`CardGrid`, `FormDialog`, `FilterChips`; any new generic UI goes in `src/ui/shared/` with a doc comment and a line in the AGENTS.md reusable list.
- Commit only by explicit path (the working tree has unrelated uncommitted work), as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`, no AI attribution, work on `develop`. Do not push.
- Update `CHANGELOG.md` (dated bullet) and `docs/backlog.md` (cut the "one-click add for known MCP servers" part from the Library item).
- Toolchain: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`. Vitest only; no e2e.

## Review Focus

- An app that exists in Composio and in the MCP catalog appears once, with both ways, and in Connected once even if connected both ways.
- No Composio key: the Composio section says "Add your Composio key"; Connected and MCP sections still work.
- Composio status unknown or rejected (`status.problem`): MCP entries unaffected, banners kept.
- A registry server whose last test failed shows "Needs attention" with the reason; deleting it moves the card out of Connected.
- Search matching nothing in any section shows one "No connectors match" line, not three.
- Registry list fails to load: the directory still renders Composio and the MCP catalog, with a notice.

---

### Task 1: Catalog entries and merge logic

**Files:**
- Create: `src/connectors/mcp-catalog.ts`, `src/connectors/directory.ts`
- Test: `tests/unit/connector-directory.spec.ts`

**Interfaces:**
- Produces (`mcp-catalog.ts`):
  - `interface McpCatalogField { name: string; label: string; kind: 'header' | 'env'; secret: boolean; template?: string }` (`template` such as `Bearer {value}`)
  - `interface McpCatalogEntry { id: string; name: string; category: string; summary: string; composioSlug?: string; transport: { type: 'http'; url: string } | { type: 'stdio'; command: string; args: string[] }; fields: McpCatalogField[] }`
  - `export const MCP_CATALOG: readonly McpCatalogEntry[]`
- Produces (`directory.ts`):
  - `type Way = 'composio' | 'mcp'`
  - `interface DirectoryItem { id: string; name: string; category: string; summary?: string; ways: Way[]; composioSlug?: string; mcp?: McpCatalogEntry; connectedVia: Way[]; registryServerId?: string; problem?: string }`
  - `buildDirectory(input: { composio: CatalogEntry[]; composioConnected: ReadonlySet<string> | null; registry: readonly McpServer[] }): { connected: DirectoryItem[]; mcp: DirectoryItem[]; composio: DirectoryItem[] }` where `CatalogEntry` is from `@/connectors/catalog` and `McpServer` from `@/api/types`
  - `searchDirectory(items: DirectoryItem[], query: string): DirectoryItem[]` (name, id, category, summary; case-insensitive)

- [ ] **Step 1: Write failing tests** in `tests/unit/connector-directory.spec.ts` named: `merges an app in both catalogs into one item with both ways`, `puts an item in connected when composio status or a registry server says so`, `matches a registry server to an entry by label`, `marks problem from last_test failure`, `search covers name, category and summary`, `composio section excludes items already shown in connected or mcp`. Use small literal fixtures; assert on ids, ways, connectedVia and section membership.

- [ ] **Step 2: Run to see it fail:** `pnpm exec vitest run tests/unit/connector-directory.spec.ts` → FAIL (module not found).

- [ ] **Step 3: Implement** both files. For `MCP_CATALOG`: look up each candidate's official documentation (use WebSearch/WebFetch on the vendor's own docs), keep only entries whose endpoint or command and credential you can confirm and that do not reach the open web; likely candidates to check first: Context7, GitLab, Sentry, Stripe, Vercel, Netlify, Neon, Linear (API-key header), Notion (integration token, stdio). Record in the commit message which candidates were dropped and why.

- [ ] **Step 4: Run tests → PASS**, then `pnpm typecheck`.

- [ ] **Step 5: Commit** the three files by path: `feat: curated MCP catalog and directory merge logic`.

### Task 2: Registry hook and connect action

**Files:**
- Create: `src/connectors/use-registry.ts`
- Test: `tests/unit/connector-registry.spec.ts` (pure helpers) 

**Interfaces:**
- Consumes: `DirectoryItem`, `McpCatalogEntry` from Task 1; `api.listMcpServers`, `api.createMcpServer`, `api.testMcpServerById`, `api.deleteMcpServer`.
- Produces: `useRegistry(): { servers: McpServer[]; loading: boolean; failed: boolean; reload(): Promise<void> }` and `connectMcp(entry: McpCatalogEntry, values: Record<string,string>): Promise<McpServer>` (stores each secret field in the Vault under `<ENTRY_ID_UPPER>_<FIELD_NAME>` using the same call `AddRegistryMcpDialog` uses, creates the server with `server_label = entry.id` and `{{vault.NAME}}` refs, then runs `testMcpServerById`) and `disconnectMcp(serverId: string): Promise<void>`.
- Helper (pure, exported, tested): `vaultNameFor(entryId: string, fieldName: string): string` → upper snake, e.g. `('context7','api-key')` → `CONTEXT7_API_KEY`.

- [ ] **Step 1: Write failing tests** `vaultNameFor builds upper snake names` and `a secret value never appears in the created server payload` (mock the api object, assert the payload holds `{{vault.…}}` and not the typed value).
- [ ] **Step 2: Run → FAIL.** **Step 3: Implement** reading `src/ui/plugins/McpServersPanel.tsx` (`buildTransport`, vault calls) first and reusing its helpers rather than copying (export them if needed with minimal changes). **Step 4: Run → PASS**, typecheck. **Step 5: Commit** by path: `feat: connect and disconnect catalog MCP servers`.

### Task 3: Directory UI (layout B), Connect dialog, states, docs

**Files:**
- Modify: `src/ui/settings/ConnectorDirectory.tsx` (sections, search, states), `src/ui/plugins/PluginsView.tsx` only if props change
- Create: `src/ui/settings/ConnectDialog.tsx`, `src/ui/settings/ConnectedMenu.tsx` (names may change; keep each file one job)
- Test: `tests/component/connector-directory.spec.tsx` (extend), `tests/component/connect-dialog.spec.tsx`
- Modify: `CHANGELOG.md`, `docs/backlog.md`, `AGENTS.md` (reusable list if a shared piece was added)

**Interfaces:**
- Consumes: Tasks 1 and 2.
- `ConnectDialog({ item, onClose, onConnected }: { item: DirectoryItem; onClose(): void; onConnected(): void })`: built on `FormDialog`; two radio rows ("Connect with Composio": sign in in the browser; "Add as MCP server": runs in your sandbox, fields for the entry's secrets) shown only when `item.ways` has both; Composio keeps the existing `connectHref(name)` flow; MCP calls `connectMcp`.
- Existing `ConnectorDirectory` props stay (`entries`, `featured`, `failed`, `initialStatus`).

- [ ] **Step 1: Before editing any UI, run the Impeccable skill** (Skill tool, `impeccable:impeccable`) and follow it for this Operate-mode refinement: run `impeccable context`, read `reference/craft-floor.md`, keep the existing identity (DESIGN.md "The Familiar Desk"), check the result with `impeccable shot` at desktop and phone widths.
- [ ] **Step 2: Write failing component tests**: `lists connected apps first, then MCP servers, then Composio apps`, `one search filters all sections into a single result list with source tags`, `an app in both catalogs shows once with both ways`, `Connect on a two-way app opens the dialog with Composio preselected`, `an MCP-only app opens straight to its fields`, `without a Composio key the Composio section asks for the key`, `a failed registry server shows Needs attention with the reason`, `registry load failure keeps the directory and shows a notice`. Mock `useRegistry` and the api.
- [ ] **Step 3: Run → FAIL.**
- [ ] **Step 4: Implement** the sections, one search box, Show all (about 12 then all), `ConnectDialog`, the Connected card menu (Manage tools opens the existing `ConnectorTools`; Reconnect re-runs connect; Disconnect confirms then `disconnectMcp` or, for Composio, the existing disconnect route if one exists, otherwise omit that item and note it). Hide Connected when empty. Source tags use astryx `Tag`/`Badge` per its docs (Badge = counts only: use Tag).
- [ ] **Step 5: Run** `pnpm exec vitest run tests/component/connector-directory.spec.tsx tests/component/connect-dialog.spec.tsx tests/unit/connector-directory.spec.ts tests/unit/connector-registry.spec.ts tests/component/mcp-servers-panel.spec.tsx tests/component/plugins-page.spec.tsx` → all PASS; `pnpm typecheck`.
- [ ] **Step 6: Look at it:** with the dev server up (herdr `agentry-web`, per the user's rule start with `hc run --bg`; do not start bare `next dev`), take `impeccable shot` of the Connectors tab at desktop and ~390px width with and without a Composio key, and fix what the shots show in one pass.
- [ ] **Step 7: Docs and commit:** CHANGELOG bullet (2026-12-19), backlog edit, AGENTS.md line for any new shared component; commit by path: `feat: one connector directory for Composio and MCP servers`.
