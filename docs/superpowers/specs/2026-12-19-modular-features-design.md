# Modular features: bots optional (design)

Date: 2026-12-19. Source: the research report `reports/Modular Agentry feature plugins.md` (agentry-web) and the user's question on 2026-12-19 ("can we make our project plugins too, bots optional, same source different ship"). The user asked for a plan; the calls below are mine.

## Intent

An operator should be able to run Agentry without bots (and later without other areas such as Kanban or workflows) from the same source and the same image, by configuration. Bots are the first feature because they are the one area the shared code knows about.

## Goals

- A feature registry in the API: `bots` first, on by default (no behaviour change for anyone who does not opt out).
- A capabilities endpoint (`GET /agents/features`) the web app reads on every page render.
- With `bots` off: no bot, room, department or replay routes (404), no bot tools or the auto-created `agentry_bot`, no Bot mode, no `/bots` pages, no bot entries in navigation or settings; everything else unchanged.
- Exact numbers for how far the code is from compiling without the bot files (a throwaway measurement), kept as a note.
- Tests run per edition so a disabled feature cannot silently rot the rest.

## Non-goals and anti-goals

- No runtime plugin install of third-party code (research: same-origin plugin JS can use the session cookie and CSRF token; Module Federation does not support the App Router; every peer product has had supply-chain incidents). Skills and MCP stay the way users add capability.
- No code removal in this work: with `bots` off the bot code still ships and is simply not mounted. A build-time exclusion (profile or build flag that drops the files) is a later step, after the seams exist.
- No database change: migrations stay unconditional (bot tables have no inbound foreign keys; unused tables cost nothing).
- No "bots only" edition: bots are agent rows on the full core API; it would only be a web navigation mode.
- Anti-goal: any change in behaviour for a deployment that sets nothing.

## Constraints

- Agents and bots stay loosely coupled (AGENTS.md, 2026-12-04): new seams must make shared code depend on the registry, never on bot modules.
- Failure is loud: unknown feature ids in config or `AGENTRY_FEATURES_DISABLE` fail startup with a named error.
- Web: a server that does not answer `/agents/features` (older API) is treated as "all features on".
- Browser never sees credentials; the capabilities answer holds only booleans.

## Approaches

1. **Config flags over one binary (chosen for this work).** Registry plus gated mounting. Smallest change, reversible, testable per edition.
2. **DSH profiles/bundles per edition** (separate bundle entries for bots). Right for build-time exclusion; needs the registry and the seams first, so it follows approach 1.
3. **Runtime install of features as plugins.** Rejected for now (security and Next.js limits above).

## Decisions (mine)

- Feature ids are a closed list in `src/features.ts` (`FEATURE_IDS`); adding Kanban or workflows later is one entry plus route tags.
- Config: `features.bots` (boolean, default true) in the plugin config; the environment variable `AGENTRY_FEATURES_DISABLE` (comma list) wins, for Docker.
- Disabled routes answer plain `404` (not 501), as if they did not exist.
- The registry is consumed by an injected `Features` object, not a global.

## Left to the builder

How to inject bot mounters into session assembly so `agent-setup.ts` stops importing bot modules, and the exact list of bot-dependent files found by the measurement task.

## Plans

- API: `~/code/dsh-agents-api/docs/superpowers/plans/2026-12-19-modular-features-api.md`
- Web: `docs/superpowers/plans/2026-12-19-modular-features-web.md` (starts after the API's Task 1 and 2 are merged)
- Starts only after the DSH pin bump branch (`chore/dsh-0.3.0-rc.4`) is merged into `develop`, so route and test files are not edited in two places.
