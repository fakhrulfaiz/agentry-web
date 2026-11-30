# Bot icons — short design addendum

Status: **proposed** (2026-11-30). Addendum to `2026-11-30-bots-in-agentry-design.md`; that spec remains the authority for the bots layer.

## Decision

Bots use Agentry's existing curated icon + colour system (`metadata.icon` / `metadata.color`, `src/agents/avatar.ts`, `AgentAvatar`). The icon is copied from the source agent at evolution and can then be changed independently for each bot in Bot settings. OpenMausBot's mascot and uploaded/generated-image avatars were reviewed but are deliberately not copied: they would add attachment storage, MIME/size validation, crop/zoom/focus state and image-generation plumbing for little gain over the existing brand-safe picker. No emoji picker is added; OpenMausBot does not ship one for bots either.

Richer icons — custom images or a wider Agentry-branded library for bots **and other entities** — are deferred to the backlog.

## Behaviour

- Evolution copies the source agent's `metadata.icon` and `metadata.color` onto the bot. The source agent is unchanged.
- `BotProfile` exposes `icon` and `color` as optional allow-listed strings. Existing bots without either value render the stable default derived from the bot id, so no migration is needed (`bot_profiles.body` is `jsonb`).
- `BotUpdate` accepts `icon` and/or `color`. The API validates both against the shared `AGENT_ICON_NAMES` / `AGENT_COLOR_NAMES` lists used by saved agents. Invalid values are rejected with a readable error; unknown stored values fall back to the stable default.
- Updating a bot's icon/colour writes both the bot profile and the bot's underlying agent-row metadata, so any other surface that reads the agent sees the same identity. Harness prompt text is never touched.
- Bot settings gains an **Icon** row: a tile trigger showing the current avatar opens a popover containing the existing `AvatarPicker`. The local preview updates immediately; the API is called only on Save, matching the rest of the settings dialog.
- Bots render their own avatar in `BotContactCard` and `BotRoom` transcript lines via `avatarOf(bot)` rather than the current `metadata: {}` placeholder. Menus and handoff targets stay text-only in v1.

## Non-goals

- No uploads, image generation, crop/zoom/focus, external image URLs, SVG, emoji picker, or OpenMausBot assets/code.
- No new routes, migrations or credential handling.
- No change to agent, environment, skill or artifact icons in this change; that wider expansion is a backlog item.

## Tests

- API: evolution copies icon/colour; update accepts valid values, rejects invalid ones, and keeps the agent row's metadata in sync.
- Web: bot contact and room transcript render the chosen avatar; the settings picker previews and sends only allow-listed values on Save.
- Focused tests only; no full-suite gate as a routine step. CHANGELOG entries in both repos record the behavior change.
