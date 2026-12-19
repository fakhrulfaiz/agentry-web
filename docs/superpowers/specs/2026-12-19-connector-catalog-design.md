# Connector catalog: Composio and MCP in one list (design)

Date: 2026-12-19. Status: the user chose layout B in the visual companion and said "just do it" (2026-12-19), so the remaining calls below are mine.

## Intent

Connectors are tied to Composio: the app list comes from Composio's catalog and "Connect" asks the agent to start a Composio sign-in. If Composio changes terms or pricing, every app connection goes with it. Agentry should own its list of apps, and an app should connect either through Composio or as a direct MCP server (one-click, secrets in the Vault). Apps already connected through Composio show as Connected in the same list.

## Goals

- One Connectors directory (Plugins, Connectors tab), layout B: **Connected** first (Composio accounts plus registry MCP servers), then **MCP servers** (a short curated set), then **More apps through Composio** (the long, searchable list, collapsed behind "Show all").
- One app is one entry. An app that can connect both ways appears once; its card names the ways ("Composio", "MCP").
- One search box covers every section; while a query is typed, results are one list with a source tag on each.
- A Connect dialog with two choices, Composio preselected, for an app that supports both; an app with one way skips the choice.
- A Connected card has a menu: Manage tools, Reconnect, Disconnect (Composio: existing flows; MCP: the registry's test and delete).
- Honest states: no Composio key (the Composio section says "Add your Composio key" in place of an empty list), a failed MCP server (a "Needs attention" tag with the reason), empty Connected (section hidden).

## Non-goals and anti-goals

- No new service and no API change in v1; the web app talks to the existing registry (`/agents/mcp_servers`) through `src/api/client.ts`.
- No OAuth for direct MCP servers: the registry stores headers and env with `{{vault.NAME}}` references only. v1 MCP entries are therefore token or API-key based or stdio. OAuth-only apps stay on the Composio path (later: DSH `mcp-manager` / `mcp-account`).
- No web-reaching tools in the curated set (search, fetch, browser): the user excluded web.
- No code or text copied from OpenBot (PolyForm Noncommercial); entries are written from each server's own documentation.
- Anti-goal: Composio-only users must lose nothing; the Composio list, status, key form and "Connect my X account" flow keep working.

## Constraints

- astryx components and tokens only, StyleX for layout glue, no raw hex/px, no `className`/`style` (AGENTS.md; DESIGN.md rules: one signal blue, flat at rest, no cards inside cards, 44px touch targets).
- Reuse `IconTile`/`AppLogo`, `EntityCard`/`CardGrid`, `FormDialog`, `FilterChips`; new generic pieces go in `src/ui/shared/` and the AGENTS.md list.
- Browser never sees credentials; secrets go to the Vault (`src/ui/plugins/McpServersPanel.tsx` `AddRegistryMcpDialog` is the pattern).
- Update `CHANGELOG.md` and keep `docs/backlog.md` current.

## Approaches

1. **Own catalog in the web app, registry for MCP, Composio unchanged (chosen).** Static curated list in `src/connectors/mcp-catalog.ts`; merge with Composio status and registry servers in the browser. Smallest change, no API work.
2. **Catalog served by the API** so bots and other clients share it. Right when a second client needs it; today the web app is the only one. Later.
3. **A connector-provider interface** with Nango/Arcade behind it. Each provider's auth and tool shapes differ, so the interface leaks. Rejected.

## Decisions (mine)

- Each curated entry is verified against the vendor's own documentation before it ships; an entry whose endpoint or credential cannot be confirmed is dropped, not guessed. Start with up to 8.
- Entry shape: `{ id, name, category, summary, transport (http url or stdio command and args), fields (header/env name, label, secret), composioSlug? }`. `composioSlug` links an app to its Composio entry so it appears once.
- A registry server counts as the MCP connection of a catalog entry when its `server_label` equals the entry id.

## Left to the builder

Exact component split inside `ConnectorDirectory`, the card menu wording, and the list of curated entries after verification.
