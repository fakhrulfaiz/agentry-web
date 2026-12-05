# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

For now, one person: the owner of a self-hosted Agentry deployment. They are technical and use Agentry daily, both to get work done through agents and to build agents, bots, sandboxes and scheduled automations. The data model already supports several owners sharing a deployment (each signed in through Keycloak or with an API key), and team and admin features are planned (F2), but nobody else uses it yet.

## Product Purpose

Agentry Web is the UI for the Agentry API. The API is the product, and other services can use it with their own key without the web app. Agentry Web renders what the API offers: chat with agents, saved agents, bots, scheduled tasks, sandboxes, plugins/connectors, artifacts, settings and the Vault.

Success: one person can do everything the API offers from a chat UI that feels as finished as claude.ai, without reading API docs.

## Positioning

Three things in one self-hosted place:

1. **claude.ai-style chat** with the same polish and familiarity.
2. **The capabilities of the DeepSeek harness (DSH)**: tool use, subagents, sandboxes that run every tool, connectors, skills, per-agent learning and scheduled runs, all visible in the chat (reasoning, tool cards, subagent cards, trajectory).
3. **Bots like Grok Bot or OpenMausBot**: personal bots with their own card, prompt and memory. Each bot has many 1:1 chats, and bots collaborate by delegating to each other.

## Operating Context

- Self-hosted with Docker Compose (web, API, Postgres, optional sandbox service) on a Linux or WSL machine, sometimes over plain HTTP on a LAN address.
- Daily loop: start a chat (choose agent, model, effort and environment), watch the agent work, answer approval and question cards, open artifacts, then turn good results into saved agents, bots or scheduled tasks.
- The backend lives in `~/code/dsh-agents-api`, the sandbox service in `~/code/agentry-sandbox`, and the priorities in `docs/backlog.md`.

## Capabilities and Constraints

- Every capability is designed API-first: the endpoint comes first and the web app renders it.
- Data is scoped by owner, and learning by owner plus agent. Learning is opt-in per agent. There is no end-user id.
- No Agentry credential ever reaches the browser: a backend-for-frontend holds it in an encrypted httpOnly cookie, the proxy has an allow-list, and state-changing calls carry a CSRF header.
- UI is built only from the astryx design system (pinned version), with StyleX for layout glue only.
- Agents and bots stay loosely coupled: shared pieces are generic, and bot code builds on them, never the reverse.
- Bots have only 1:1 chats. Group chats are retired, so collaboration works through delegation.
- Terms: owner, agent (saved or built-in "Agentry"), bot, chat/session, environment/sandbox ("Runs on"), connector/app, skill, artifact, scheduled task, Vault secret.

## Brand Commitments

- The name is "Agentry", and the built-in assistant is "Agentry" (Ask Agentry).
- Agentry's own brand uses no Anthropic name, logo, mark, licensed fonts or exact colors. Third-party integrations may show their own name and logo where the integration appears (connectors, Connect agents).
- Copy uses plain everyday words, not jargon ("Runs on", not "environment provider").

## Evidence on Hand

- Real backend output recorded as fixtures in `tests/fixtures/live/`.
- There are no customers, testimonials, usage numbers or pricing. Do not invent any.

## Product Principles

1. **Show the agent's work.** The user can always see what an agent did (reasoning, tools, subagents, sandbox activity) and approves risky actions before they happen.
2. **Never hide information.** Redesigns and simplifications keep every important fact reachable, and icon buttons stay icons.
3. **Plain words.** Every label, notice and error is written for a person, not for the API.
4. **The API leads, the UI follows.** No capability exists only in the web app.
5. **Familiar first.** Where claude.ai already set an expectation, meet it, and spend novelty only on what Agentry adds.
