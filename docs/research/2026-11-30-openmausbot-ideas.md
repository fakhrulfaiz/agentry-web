# OpenMausBot ideas for Bots in Agentry — research report

Date: 2026-11-30
Status: research only; nothing here is approved scope or copied code.

## Scope and method

The user asked what OpenMausBot can do that Agentry's new Bots layer could also do — **ideas only, to be built our own way**. Three surveys were made of `/home/mffaiz/code/OpenMausBot`: (1) user-facing UI and settings, (2) bot configuration and safety, (3) proactive/operational behaviour. Sources: app source, `packages/phone-protocol`, `server/`, `apps/docs/content/docs/features/`, `docs/verification/`, and design/spec notes. Screenshots were inventoried by path but not visually inspected. Every path below is relative to the OpenMausBot repo root unless stated otherwise.

The design this informs is `docs/superpowers/specs/2026-11-30-bots-in-agentry-design.md`. Nothing in this report changes that design; it is a menu of candidates for later planning.

## The one big finding

OpenMausBot's real product isn't a chat skin — it's an **operating surface for asynchronous agents**: an Inbox for blocked work, status language on every thread, per-bot configuration with history and preview, routines that post only useful results, approval fences and provenance, usage/cost visibility, and restart-safe jobs. Agentry already has the harder machinery (sessions, SSE, jobs, schedules, approvals, per-agent learning, sandboxes, BFF-held credentials, trajectory). So our version can be smaller and stronger: reuse those primitives, build the management surface around them, and do not import OpenMausBot's providers, SQLite, team/cloud hierarchy or phone stack.

---

## Part 1 — UI and settings ideas (ranked)

### Tier 1 — highest value

1. **Three stable places: sidebar, chat, per-bot panel.** `DESIGN.md`, `src/components/Sidebar.tsx`, `src/components/ChatView.tsx`, `src/components/bot-panel/PanelShell.tsx`. Conversations live in the sidebar, work happens in chat, everything about one bot lives in its panel. → Agentry: a dedicated Bots workspace with session list, room pane and agent drawer mapped to saved agents, sessions, learned skills, connectors, environments, schedules and trajectory.
2. **Bots as durable teammates, threads as independent work.** `apps/docs/content/docs/features/bots-and-tasks.mdx`, `src/components/SidebarThreadRow.tsx`, `docs/verification/threads.md`. One identity, many independent transcripts and states. → Agentry: bot identity on the bot record, each room/session its own state.
3. **Sidebar status language: working, queued, waiting, unread, snoozed.** `src/components/SidebarThreadRow.tsx`, `SidebarWorkingStep.tsx`, `SidebarAttentionPanel.tsx`. Async agents need more than an unread dot. → Compact row marks for running sessions, approvals needed, queued lines, scheduled results and snoozed rooms; avoid global count badges.
4. **A unified Inbox for anything needing the user.** `src/components/inbox/InboxPanel.tsx`, `InboxReading.tsx`, `InboxAnswer.tsx`, `InboxQuestionAnswer.tsx`. Approvals, questions, mentions, routine reports, handoffs and failures in one place; tabs Needs you / For your info / Done. → Mirror Agentry approvals, question cards, scheduled-run results, delegated handoffs and job failures, answered back in the originating session.
5. **Answer cards usable in chat and Inbox.** `apps/docs/content/docs/features/approvals-and-inspector.mdx`, `docs/verification/question-cards.md`, `packages/phone-protocol/src/ask-question.ts`, `approval-mode.ts`. Choices, recommended options, free text and settled states are first-class. → Add provenance and "answered elsewhere" state to Agentry's approval card so the parent chat never looks stale.
6. **Reactions as lightweight answers.** `src/components/Reactions.tsx`, `docs/verification/reactions.md`. 👍/👎 as yes/no on questions; other reactions as quiet context. → Accessible labelled actions for Approve, Deny, Pin, Star, Noted; only treat thumbs as decisions on messages that actually ask.
7. **Command palette plus per-chat find.** `src/components/CommandPalette.tsx`, `ChatFindBar.tsx`. Cmd/Ctrl+K reaches bots, conversations, settings rows, automations and page targets. → Bots palette for agents, rooms, approvals, scheduled runs, artifacts and settings anchors, with separate in-room find.
8. **Composer as the single control surface.** `src/components/Composer.tsx`, `ComposerPlusMenu.tsx`, `ComposerQueuedMessages.tsx`, `MentionMenu.tsx`. Attachments, mentions, dictation, slash commands, model choice, mode, queued messages and steering in one place. → Keep Agentry model/effort/environment; add @mentions, slash commands and visible queued-message state.
9. **Bot picker / new-chat without forms.** `src/components/BotPickerList.tsx`, `SidebarNewChatPanel.tsx`. New bot, template, channel and existing contacts in one surface; templates open editable drafts. → "New chat with a Bot" offers saved agents, built-ins, library agents and "create one by asking Agentry".
10. **Bots set themselves up in chat.** `DESIGN.md`, `src/components/onboarding/HelperIntro.tsx`, `bot-panel/TryAsking.tsx`. Setup questions in chat, not a wizard. → The maker asks and creates; show a reviewable change summary.
11. **Simple and Advanced settings modes.** `DESIGN.md`, `src/components/settings/settings-index.ts`, `docs/verification/bot-settings.md`. Ten everyday entries first, orchestration knobs behind Advanced, searchable with deep links. → Bots defaults: agents, chats, Inbox, schedules; advanced behind one toggle, still searchable.
12. **Per-bot panel with Details, Library, Computer tabs and stacked pages.** `src/components/bot-panel/PanelShell.tsx`, `page-registry.ts`, `pages.tsx`. Back stack instead of nested dialogs. → Drawer tabs Profile / Work / Runtime with stacked subpages for memory, skills, grants, environments, schedules, usage.

### Tier 2 — very high value

13. **Inbox active-thread view.** `InboxActive.tsx`, `PinnedThreads.tsx`, `FinishedThreads.tsx`, `docs/verification/inbox.md`. Needs you / pinned / finished triage. → Filters for Needs you, Running, Finished, Scheduled, Pinned with exact-session deep links.
14. **Pinned messages and conversations.** `PinnedMessagesMenu.tsx`, `SidebarPinnedThreadsPanel.tsx`. Lift decisions out of long transcripts. → Pin messages in rooms and pin rooms in the sidebar.
15. **Lazy message action tray.** `MessageActions.tsx`, `message-menu.tsx`, `ChatMoreMenu.tsx`. Actions appear on hover/focus/touch: copy, pin, retry, read aloud, raw view, regenerate, edit, fork, copy ID. → Open in Trajectory, Fork from here, Retry with another model, Save as skill, Copy ID.
16. **Fork, edit and branch from an earlier message.** `ComposerFork.tsx`, `docs/verification/threads.md`. New path instead of resuming stale provider state. → First-class Bots fork creating a new session seeded from transcript up to that point, with a link back.
17. **Conversation list inside the bot panel.** `bot-panel/Conversations.tsx`, features doc. Recency, previews, search, archived threads, show all. → Each bot's own sessions with status, last line, star/archive state.
18. **Try-asking cards / starter prompts.** `bot-panel/TryAsking.tsx`, `onboarding/HelperIntro.tsx`, `src/components/shared/PromptChips.tsx`. Concrete asks teach what an empty bot does. → Generate chips from agent description, learned routines and connected apps (Agentry already has `src/ui/shared/PromptChips.tsx`).
19. **Visible, editable memory.** `bot-settings/MemorySection.tsx`, `bot-panel/MemoryText.tsx`, `use-memory-doc.ts`. Plain text, preview of how it enters the prompt. → Agentry's reviewed notes with usage meters, review state and per-item removal.
20. **Instruction history with Undo.** `bot-settings/SoulSection.tsx`, `HistorySection.tsx`, `docs/verification/bot-settings.md`. SOUL changes logged as lines with Details and Undo. → Instruction, skill and learning-approval history with diffs and rollback where possible.
21. **Prompt preview / "what this bot sees".** `bot-settings/PromptPreview.tsx`. Connect a setting change to the actual prompt. → Read-only effective setup: instructions, social layer, learning, skill index, app grants, environment, model.
22. **Skill library with safe import and per-bot switches.** `bot-settings/SkillsSection.tsx`, `features/skills.mdx`, `docs/verification/skill-approval-lifecycle.md`. Off until reviewed; cheap index. → Explicit provenance: learned by this agent / shared library / built-in.
23. **Skill Burger: save a multi-step run as a skill.** `docs/verification/chat-ui.md`. Floating card after a real run, one click, Undo. → Stage into that bot's learned skills rather than a generic library item (ties into the existing self-learning backlog).
24. **Routines with results delivered into chat.** `automations/AutomationPanel.tsx`, `features/automation.mdx`, `ChatView.automation.test.ts`. One useful result per run in a fixed chat. → Scheduled-run summaries in the relevant Bot room with See run / Run now / Needs you / Nothing new.
25. **Automations calendar and list.** `automations/AutomationsCalendar.tsx`, `NewAutomation.tsx`. Queued, active, waiting, completed, missed, failed, cancelled receipts. → Bots calendar for scheduled sessions/jobs with filters by agent and environment.
26. **"Remember the last run" for routines.** `features/automation.mdx`. Bounded continuity (2,000 chars) instead of starting blind. → Optional continuity mode for scheduled Bot runs with a preview of injected context.

### Tier 3 — strong differentiators

27. **Rooms with explicit responder rules.** `room-panel/RoomPanel.tsx`, `ResponderPage.tsx`, features doc. Lead / Auto / Everyone / Mentions-only, turns per member. → Bots group rooms with who-answers controls, mention-only default, per-agent turn limits and a summary line after each bot's work.
28. **Stop/pause one participant without stopping the room.** features doc, `RoomMoreMenu.tsx`. `stop @Bot`, Resume, per-bot Stop. → Per-bot working row with Stop/Resume and hold state across reloads.
29. **Delegation status lines.** features doc, `HandoffReply.tsx`, `HandoffPreview.tsx`. "Sent to Bolt", "Bolt replied", direct-delegation lines. → Child runs as compact status lines plus expandable cards with final/failure/cancel states.
30. **Second-opinion threads.** features doc. Short review threads on other models. → "Get a second opinion" opens child sessions on other configured models and returns a comparison.
31. **Checker/reviewer workflow.** features doc, `EveryBotRules.test.ts`. Draft → checker → revise with changed-fact report. → Reusable pattern for saved agents working on documents, plans and code.
32. **Chat widgets for forms, lists, tables, charts.** `docs/verification/widgets.md`, `packages/phone-protocol/src/widget.ts`, `widget-input.ts`, `widget-chart.ts`. Pressed widgets settle into compact receipts. → Widgets for approvals, short forms, result tables, environment choices and routine creation.
33. **MCP/app setup as conversational cards.** `McpServersPanel.tsx`, `PluginsPanel.tsx`, `docs/verification/mcp-sign-in.md`, `packages/phone-protocol/src/mcp-request.ts`. Connect where the task needs it. → BFF-held credentials; friendly Connect cards and per-agent grant confirmations in Bot chat.
34. **Saved steps / deterministic replay.** `docs/verification/saved-steps.md`, `SavedStepsChip.tsx`, `packages/phone-protocol/src/saved-steps.ts`. Replay exact computer steps with no model call and safe fallback. → "Replay saved steps" chip for repeated sandbox/browser tasks, clearly labelled as replay.
35. **Inspector and run log.** `RunLog.tsx`, `usage/TraceView.tsx`, `TraceWaterfall.tsx`. Tool calls, statuses, retries, raw events, redacted copy. → Link the action tray to Agentry Trajectory with redacted run-log copy and step-level jumps.
36. **"Now" details for long-running work.** `docs/verification/chat-ui.md`, `ChatActivity.tsx`. Working line names the current action and elapsed time. → Compact live activity line expanding to steps, last output and Jobs/Trajectory link.
37. **Usage chip with honest token/cost breakdown.** features doc, `usage/UsageInsights.tsx`, `GroupUsageChip.tsx`. Uncached/cached input, output, cost when known; missing data not shown as zero. → Per-session usage hover card including cached tokens, child usage and scheduled totals.
38. **Attachments gallery and explicit media loading.** `AttachmentGallery.tsx`, `docs/verification/chat-polish.md`. Compact images/docs, show more/less, video only on request. → Agentry artifacts/files as inline galleries with safe previews and no autoplay.

### Tier 4 — phone, scale, organization

39. **Phone web app using the same workspace.** `docs/phone-web-app.md`, `docs/verification/phone-web-app.md`, `docs/multi-device.md`. Same bots in a phone-shaped window; limitations stated plainly. → Make Bots PWA-aware later: chat, Inbox, approvals, voice notes, exact-thread notification links.
40. **Notification policy tied to explicit triggers.** `docs/notification-and-proactivity-qa.md`, `packages/phone-protocol/src/notification.ts`. Only approvals, questions, takeover, non-empty finishes and routine failures, targeted to exact thread. → Calm event-based notifications: needs you, run failed, finished with result; deep link to the exact session/card.
41. **Voice replies, voice notes, dictation, calls.** features doc, `SpeakButton.tsx`, `CallSheet.tsx`, `LiveCallSettings.tsx`. Voice notes searchable with transcripts; calls narrate and can answer approvals. → Read-aloud/voice notes first; if calls follow, keep transcripts and "voice answered" provenance.
42. **Departments/sections as folders, not walls.** features doc, `SidebarSections.tsx`, `docs/verification/sidebar.md`. Group, reorder, rename, shared instructions, still collaborate. → Group Bots by project/team; organization only, never permissions.
43. **Owner/chief model for escalation.** features doc, `TeamCanvas.tsx`, `TeamSettingsDialog.tsx`. Coordinator receives problems, failures and summaries. → Later F2-style escalation agent for failures and requests.
44. **Team map / who reports to whom.** `TeamCanvas.tsx`, `SidebarPeople.tsx`, `docs/verification/teams.md`. Visual map for large rosters. → Lightweight Bots roster: agent, owner, apps, environments, routines, activity.
45. **Package/team sharing with review before install.** README, `conversation-share/ConversationShareDialogs.tsx`, `docs/team-sharing.md`. Share card lists bots/skills/routines/apps but excludes chats, memory, keys. → Reviewed agent export/import with paused schedules, disabled connectors, no memory or credentials.
46. **Defaults for new bots.** `docs/verification/bot-settings.md`, `SettingsDialog.tsx`, `packages/phone-protocol/src/default-bot.ts`. Starting profile/model/skills/routines/visibility. → Workspace defaults for model, environment, grants, learning and starter skills with preview.
47. **Browser/computer panel tied to one bot.** `bot-panel/ComputerTab.tsx`, `BrowserPanel.tsx`, `ComputerFilesPane.tsx`, `DesktopViewer.tsx`. Live preview, files, takeover. → From a Bot open its sandbox, files, browser, terminal and preview ports.
48. **Vault-style secrets shown as configured flags.** `settings/pages/AppPages.tsx`, features/skills doc, README. Existence, not value. → BFF-held credentials; show configured / needs attention only.
49. **Narrow-window and touch adaptations.** `DESIGN.md`, `docs/verification/chat-ui.md`, `docs/verification/mentions.md`. Touch targets, RTL, reduced motion, compact rows. → Astryx tokens, keyboard-first menus, tested narrow widths.
50. **Replayable onboarding and first-chat tour.** `onboarding/WelcomeFlow.tsx`, `GuidedTour.tsx`, `FirstConversationTour.tsx`, docs. Two screens then chat; spotlights only for what is missing. → Create one useful starter bot, send the first suggested ask, replayable spotlights.

---

## Part 2 — bot configuration and settings ideas (ranked)

1. **One complete, addressable bot profile.** `packages/phone-protocol/src/wire.ts`, `server/store.ts`, `docs/superpowers/plans/2026-08-31-02-bot-profile.md`. Identity, model, execution place, permissions, skills, routines, memory summary in one object. → The saved/bot agent record is already that profile; keep memory, skills and grants attached to it.
2. **SOUL / standing instructions as persona, with drift detection.** wire/store/bot-profile docs, `docs/verification/bot-settings.md`. Stable personality with power-user file edits. → Put the social layer beside instructions, learning and skills as one "who this bot is" story.
3. **Version history, diff, undo, guarded rollback.** `docs/verification/bot-settings.md`, bot-profile plan. Recover mistakes; reject stale restores. → Agent settings history built on learning approvals and skill versions already present.
4. **Per-bot memory as plain Markdown with budget, topic files, redaction.** `docs/memory.md`, `server/store.ts`. Inspectable, correctable memory with secret filtering. → Reviewed per-agent notes, stronger than loose files.
5. **Automatic memory upkeep and fact capture.** `docs/memory.md`. Nightly tidy-up, "About me". → Self-learning upkeep with review, quotas, provenance (better than silent rewrites).
6. **Thread-scoped memory.** `docs/memory.md`. Prevent client A's details leaking into client B's thread. → Per-room learned context separate from agent-scoped reviewed skills.
7. **Approval levels per bot and per conversation.** `docs/approval-levels.md`, wire. Ask / Auto-accept edits / Approve for me / Full access / Custom. → One clear autonomy dial per bot/room on the existing card system.
8. **Approval level flowing through delegated work.** approval doc, `server/store.ts`. Prevent restricted bot handing off to higher-authority teammate. → Carry parent approval posture into saved-agent delegation.
9. **Approvals cannot be borrowed through text/webhooks/other bots.** `docs/approval-levels.md`. Blocks prompt-injection authority escalation. → Product promise: only a real card in the acting bot's room grants authority.
10. **Strict per-bot tool selection.** `docs/tool-selection.md`, `docs/superpowers/specs/2026-09-30-per-bot-tool-scoping-design.md`, wire. Allow/exclude selectors, excluded tools never usable. → "Tools this agent may use" list on app grants.
11. **Per-bot connector grants and tool-level scoping.** wire, `docs/composio.md`. Read/write scopes and exact tools. → Reuse saved-agent grants; BFF-held keys, per-session enforcement.
12. **Outbound send policy.** wire, approval doc. Ask before external sends vs allow. → One "sending on your behalf" setting enforced by cards and connector scopes.
13. **"Works on" execution surface.** wire, `docs/verification/bot-settings.md`. Auto / this computer / cloud computer / VM / browser / off. → Map to Agentry environments: server, named sandbox, browser preview, none.
14. **Cloud bot box with isolation.** `docs/bot-box.md`. No cross-bot folders, private network or metadata. → Sandbox backend already isolated.
15. **Per-process credential broker.** `docs/bot-box.md`. Keys out of the bot process. → BFF-held secrets, capability-based tool calls.
16. **Bot API with hashed one-time key and confined calls.** `docs/bot-api.md`. External apps talk to a bot without owner authority. → Later: scoped agent inbox using allow-list and approval cards.
17. **Optional "acts as me" API key.** `docs/bot-api.md`. Unattended automation with explicit risk. → Strongly labelled owner-only mode if ever needed.
18. **Bot-to-bot work across servers.** `docs/bot-api.md`. Secrets stripped, results informational. → Saved-agent delegation with approvals inside the acting surface.
19. **Templates/packages without credentials or memory.** `docs/team-sharing.md`, bot-profile plan. Safe sharing. → Agent export/import with reviewed skills and server-held keys.
20. **Organization library with signed releases and preserved local edits.** `docs/org-library.md`, `docs/desktop-library.md`. Curated updates that respect changes. → Later team library that never overwrites learning/approvals/connections.
21. **Saved defaults for new bots.** `shared/new-bot-defaults.ts`, `server/new-bot-defaults.ts`, settings doc. → Agent template + learning defaults, schedules paused and connectors ungranted.
22. **Random non-repeating name suggestions with provenance.** settings doc, `src/data/given-names/`. → Branding-safe naming from agent templates.
23. **Routines attached to a bot, paused imports, run-now.** new-bot-defaults files, settings doc. → Scheduled runs presented as one agent's routines.
24. **Pause bot / department / everything.** `docs/pausing-bots.md`. One switch stops effort without deleting context. → Owner-only pause/resume for an agent or all agents.
25. **Per-bot model selection with provider, effort, variant.** wire, new-bot-defaults, `docs/custom-engines.md`. → Existing model/effort picker in agent/bot editor.
26. **Ordered fallback models, opt-in.** wire. Recovery without silently changing saved model. → Backup model list used only before accepted prompt/outward action.
27. **Helper model for background text jobs.** wire, `docs/memory.md`. Cheap triage, opt-out. → "Background model" beside memory/learning settings with cost visibility.
28. **"Check before done" / second opinion.** `src/components/bot-settings/sections.ts`, wire. Reviewer pass before reporting done. → Reviewer subagent pattern with separate model attribution.
29. **Fast decision model for room routing.** `docs/decision-model.md`, wire. Cheap responder choice with fail-open. → Later lightweight router with default fallback; explicit routing in v1.
30. **Chief of Staff / managed sections.** wire, approval doc. Coordinator for a department. → Later orchestrator saved agent delegating only to chosen agents.
31. **Reports-to / created-by metadata.** wire. Knows whose inbox gets approvals and results. → Owner-scoped agents and notification targets.
32. **Per-bot visibility.** wire, `docs/verification/shared-workspace-governance.md`. Everyone / admins / named people. → Later workspace visibility with hidden resources returning no details.
33. **Hidden bots excluded from mentions and rosters.** `server/store.ts`, wire. Helper bots invisible in normal conversations. → Helper agents hidden from delegate pickers by default.
34. **Sidebar sections and managed sections.** wire, settings doc. Large rosters navigable. → Reuse workspace grouping for bots as folders of agents.
35. **Name, title, description as identity and routing metadata.** wire, decision doc. One-line job statement. → Saved agents already require a description; bots inherit it everywhere.
36. **Colour, avatar, crop/zoom/focus, mascot.** wire, settings doc. Recognizable companions in a crowded sidebar. → Icon tiles + bot avatars within Agentry branding rules.
37. **Reply style per bot.** wire, `bot-settings/sections.ts`. Terse/formal/verbose/quiet. → "How this agent replies" beside instructions.
38. **Voice, live-call voice, voice notes, speak switches.** wire, sections. Distinct voices, per-bot control. → Per-agent output capability, off by default for sensitive agents.
39. **Browser tool access and named profiles.** wire, settings doc. Private vs named signed-in browser. → Connect to Browser tab and sandbox browser image; keep sign-ins/takeover explicit.
40. **Browser step recording with screenshots and notes.** wire, sections. See what was clicked and why. → Render in Trajectory.
41. **Saved steps replay.** `docs/superpowers/specs/2026-10-27-saved-steps-design.md`. Repeated tasks become deterministic and cheap. → Learned skills as reviewable, sandbox-scoped recipes.
42. **MCP setup from chat.** `docs/superpowers/specs/2026-11-01-mcp-in-chat-design.md`. Add/enable/test/sign-in/change/remove in place. → Connector cards in Bot chat; credentials never in browser.
43. **MCP changes cannot self-widen tool scope.** MCP design doc, tool-selection doc. → Adding a connection never expands approved tool set.
44. **One `app_settings` tool.** `docs/superpowers/specs/2026-11-12-app-settings-tool-design.md`. Bot finds/explains/changes settings in chat. → Ask Agentry as front end to bot/agent settings.
45. **Setting tiers: safe, secret, owner-only, with Undo.** app-settings design doc. → Safe settings apply; secrets use connector cards; dangerous settings stay BFF/admin.
46. **Skills per bot with enable/disable and review warnings.** settings doc, sections. → Shared activation/review model with library vs learned provenance.
47. **Installed playbooks with triggers.** wire, team-sharing doc. Work habits without code execution. → Reviewed agent skills, no hidden execution.
48. **Installed package provenance and release identity.** wire, org-library doc. → Show what was inherited and what the owner changed at import.
49. **`find_tool` / `use_tool` bridge.** `docs/agents-tool-bridge.md`. Huge catalogs cut down for small-context models. → Same idea as the planned large-MCP searchable-tools work; approvals unchanged.
50. **Working folder / cwd pinning.** wire, bot-box doc. Stable project folder. → Sandbox workspace choice for a bot.
51. **Cloud backend choice and VPS controls.** wire. → Named environments, sandbox state, Start/Stop.
52. **Thread-level model, approval, surface pins.** wire. Per-conversation overrides. → Mid-chat model/effort already supported; add per-room autonomy/environment overrides.
53. **Prompt-cache keep-warm.** wire. Faster/cheaper replies for frequent bots. → Reliability toggle with cost shown beside usage.
54. **Queue/park DMs during delegated work.** wire, `docs/specs/steer-vs-queue.md`. → "Interruptibility" setting for multi-step/scheduled agents.
55. **Webhooks and outside-work labeling.** wire, composio doc. External triggers labelled untrusted. → BFF + cards keep webhook turns clearly not owner-authored.
56. **Usage caps per bot/server.** `docs/usage-caps.md`. Stop unattended work, not user chat. → Daily/monthly caps charged to initiating bot.
57. **API rate/concurrency limits.** bot-api doc. → Proxy layer gives each bot a quota story.
58. **Admin activity log for visibility/permission changes.** governance doc. → Auditable, redacted agent/connector changes.
59. **Stand-ins for bots hosted elsewhere.** `server/store.ts`, `bot-link-host.ts`, `bot-link.e2e.test.ts`. Talk to remote bots without duplicating them. → Later remote agent references/live linked views.
60. **Deep links to a bot or exact chat.** `docs/desktop-chat-links.md`. → Internal shareable URL opening exact bot room without extra authority.
61. **"Make this server my home" placement.** `docs/multi-device.md`, `docs/verification/own-home.md`. Bots/chats/memory/routines on always-on machine. → Named home environment; no state duplication.
62. **Advanced settings dialog with 16 searchable sections.** `bot-settings/sections.ts`, settings doc. → One Bot page with search across identity, tools, memory, routing.
63. **Simple six-tab bot panel with in-place editing.** settings doc. → Compact bot basics first, advanced one step away.
64. **Defaults editor as its own settings surface.** settings doc, `server/new-bot-defaults.ts`. Explicit opt-out and validation. → Workspace defaults visible and editable; routines/connectors inert at creation.
65. **Phone app permissions per bot (`phoneApps`).** wire. → Per-agent device capabilities, gated by owner.
66. **X research / team-file edit switches.** wire, sections. Expensive or shared-file tools explicitly granted. → Treat as connectors/sandbox capabilities, off by default, counted in usage.
67. **Saved package/skill support files with text-only limits and secret scanning.** team-sharing doc, new-bot-defaults. → Import shows exactly which files travel; learned skills kept separate.
68. **Verification docs as a product contract.** settings/governance/own-home verification docs. Written evidence for complex behavior. → Living verification notes where approvals, learning and sandbox state intersect.

---

## Part 3 — proactivity and operations ideas (ranked)

OE = over-engineered for a personal v1; useful as a later reference, not a requirement.

1. **One daily "brief" card edited in place.** `docs/proactive-routines.md`. One scheduled run writes one updatable card, posts only when non-empty, each row is an action. → Agentry: one schedule-backed job with cheap checks first; **build**, skip multi-account/quiet hours.
2. **Natural-language schedules with timezone, next dates, pause, edit, undo.** `docs/routine-schedules.md`. People say "every month on the 1st at 9am Asia/Kolkata", not cron. → Owner timezone, next occurrences, existing Scheduled page for pause/edit/undo; **build**.
3. **In-conversation "check back later".** routine doc. Small one-shot follow-up, not a full routine. → Check-back job attached to same session, wakes once with a note; **build** (1 min–90 days, per-session cap).
4. **Occurrence ledger: one scheduled occurrence starts once.** routine doc. Restarts/clock changes cannot duplicate work. → Durable id/status per occurrence in jobs; simple version **build**, leases later.
5. **Single "Needs you" inbox across chats and runs.** `docs/verification/inbox.md`, notification doc. → Answers clear badges everywhere; **build**.
6. **Strict notification policy, exact session targeting, no hidden heartbeat.** notification doc. Notify only blocked input, sign-in, failure, non-empty finish, routine failure. → Explicit rule: proactivity only from schedules, jobs, webhooks or user-started work; **build**.
7. **Approval levels with mid-turn changes and narrow standing grants.** approval doc. Apply to next decision; always-allow only for exact no-send tools. → **Build** scoped grants; department pushes are OE.
8. **Read-and-draft fence for proactive work.** proactive/verification docs. Briefs may read but not send, browse, write memory or act on injected content. → Allow-only jobs with no send tools; **build**.
9. **Cheap helper-model triage before full turn.** proactive/decision docs. → Toolless classification then one real session only for drafting; **build** if mail/calendar in scope.
10. **One job lifecycle for delegated/background work.** `docs/runtime-contract.md`. Queued → running → waiting → needs input → resumed → terminal, one wake per result. → **Build** a single lifecycle.
11. **Restart policy distinguishing safe reruns from acted side effects.** runtime/room-coordination/recovery docs. → Rerun only work that hasn't acted outward, fail work that has; **build**, high value.
12. **Usage ledger with traces and attribution.** `docs/verification/usage-ledger.md`. → Per-owner ledger by session/agent/schedule with links to trajectory; compact version **build**.
13. **Usage caps stopping unattended work, not user chat.** `docs/usage-caps.md`. No mid-turn cancellation, one notice, skipped occurrences counted. → Simple daily caps **build**.
14. **Automation reports quiet when nothing happened.** `docs/verification/automation-reports.md`. → One result card only when non-empty, hold until chat idle; **build**.
15. **Zero-AI waits.** `docs/verification/waits.md`, spec. Check file/URL/job/idleness in plain code, then resume one session. → Few probe types **build**.
16. **Tasks inside rooms with receipts, steering, scoped Stop.** room-coordination doc. → Selective: useful once rooms are real; full parallel multi-member UI is OE.
17. **Truthful bot-to-bot statuses and bounded holds.** delegation-mailbox doc, runtime contract. Available / working / waiting-on-you, one expiry. → Selective, useful with heavy delegation.
18. **Harness-written provenance on delegated/scheduled/external messages.** runtime/approval docs. Only a real card grants authority. → **Build**, high security value.
19. **Question cards with choices, defaults, typed answers.** runtime/inbox docs. → **Build** as approval-style cards resuming originating session.
20. **Durable goals with bounded rounds and pause reasons.** `docs/plans/2026-09-02-goal-mode-v2.md`. → Selective: bounded continuation, busy-wait, no-progress guard; verifier panels OE.
21. **Sentinel-style read-only health scanning.** `docs/sentinel.md`. Group normalized failures, link evidence, store no raw content. → Selective; autonomous fixers OE.
22. **Incident escalation to a "Problems to look at" thread.** `docs/team-incidents.md`. → Selective for personal install: failed jobs in one chat with retry/stop/explain; team hierarchy OE.
23. **Bounded memory with upkeep, journal, undo.** `docs/memory.md`. Source quotes, expiry/supersede, credential redaction. → **Build** with self-learning; already aligned with the backlog.
24. **Guarded external sends.** `docs/verification/guarded-messages.md`. Idempotency key, exact approval mode, scoped interrupt. → **Build** if webhooks/Bot API planned.
25. **Backup models and usage-limit takeover.** recovery docs. Switch only before accepted prompt/outward action. → Selective; valuable for schedules.
26. **Pause one agent or all agents.** `docs/pausing-bots.md`. Cancel active work, quietly skip triggers. → **Build**, simple and high value.
27. **Skill proposal lifecycle tied to chat lifetime.** `docs/verification/skill-approval-lifecycle.md`. Deny settles, delete clears, denied name can be reproposed. → **Build** with self-learning.
28. **First-hour setup and day-two value recap.** `docs/verification/first-hour.md`. Essential connectors, one daily brief, concrete recap. → Selective, optional and skippable.
29. **Bot API with confined external calls and "acts as me".** `docs/bot-api.md` — partly OE; a simple confined webhook-to-session path may be worth it.
30. **Content-free phone push.** `docs/phone-push.md` — full APNs/FCM OE; browser/email/Telegram delivery is smaller.
31. **Privacy allowlisted analytics.** `docs/analytics.md` — OE for personal v1.
32. **Remote announcements / release cards.** `docs/announcements.md` — OE; use the repo changelog.
33. **Desktop/VPS supervisor recovery.** `docs/verification/desktop-server-recovery.md`, `vps-recovery.md` — OE for hosted web; keep only "interrupted turn must not be silently replayed".
34. **Multi-home, cloud, team, department, branding.** `docs/team-cloud.md`, `multi-device.md`, `organization-branding.md` — strongly OE for personal v1.
35. **Voice/live-call surfaces.** `docs/voice-mode.md`, `phone-web-app.md` — OE unless voice becomes a stated priority.

---

## Synthesis — shortlist for the plan

1. Needs-you Inbox for approvals, questions, scheduled results and job failures, answering in the originating room.
2. Bot panel with effective-setup preview, visible memory/history and Try-asking chips.
3. Routines into rooms as quiet result cards, plus in-chat check-back and optional last-run continuity.
4. Approval provenance and read-and-draft fence, with pause agent/all and simple usage caps.
5. Message action tray linking to Trajectory, Fork-from-here and Save-as-skill.
6. Sidebar status language and compact live activity line.
7. One job lifecycle with restart safety and an occurrence ledger for schedules.

**Explicitly out of scope for personal v1:** team/cloud/department hierarchy, Chief-of-Staff bots, cross-server bot links, "acts as me" API keys, voice calls, model-based Auto router, deterministic step replay, telemetry, org-wide library releases and full usage waterfall reporting.

## Open notes

- Screenshots were not visually inspected; UI ideas come from source and docs, so visual polish needs its own pass later.
- Part 2 and Part 3 overlap with Part 1 on Inbox, memory, skills and schedules by design — they were surveyed from different angles.
- No code was copied or written; the goal is to build our own versions with Agentry's primitives.
