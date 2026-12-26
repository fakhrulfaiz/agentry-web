# Branches and Story: see who did what, and when (design)

Status: approved by the user 2026-12-26, with the Agent Board added as step 5. Built the same day.

## Why

When an agent gives work to several subagents, a chat shows one card per subagent. Nobody can see who worked at the same time, who is slow, or when the results came together. Trajectory has the times, but draws all subagents on one line, and its list is made for developers.

**Good when:** a person looks at a running chat on a phone and says who is working and who failed, without opening anything.

**Not good when:** the picture shows something the records do not say; a chat without subagents gets longer; the page becomes slow with long chats.

The idea comes from affectUI's Agent Branches and Agent Activity Log (the user's reference). Both are paid components, so no code, text or art of theirs is used: only the idea, in our own look.

## What the person sees

### In a chat
- A turn with **two or more subagents** shows one picture above their cards: the main agent on the first line, a line for each subagent, bars for what each did. It moves while they work.
- When the turn ends it folds to one row: "3 subagents, 1:18" and their colours. Click to open it again.
- With no subagent, or one, nothing changes.
- The Tasks tab's **Flow** view is replaced by the same picture (List stays).

### In Trajectory
- The top chart becomes the same picture, large, when a chat has subagents. Without them the chart stays as it is. Drag to pick a time, the wheel zoom and Duration keep working.
- **Story | Details** above the list. Details is today's list. Story is one plain sentence per thing that happened: colour, who, what, time. The choice is remembered. Story is first.
- A click on a bar or a sentence opens the same details panel as today.

### Rules of the picture
1. Only recorded times are drawn. A step without a time is left out.
2. A branch starts where the call that started the subagent is, and joins at the main agent's first step after the subagent ended. If there is no such step, it does not join.
3. Steps that follow each other and are of the same kind become one bar ("Read 12 pages"). A bar too narrow for its words shows none; the words are in its tooltip and in Story.
4. Red with a cross: failed. Yellow with "Needs you": it waits for an answer. Never colour alone.
5. Colours by order of start: blue (main agent), teal, orange, purple, pink. They passed the colour-blind check in this order, light and dark. From the sixth line on: grey. A line keeps its colour.
6. More than six lines: the first six and "Show 4 more".
7. A phone puts names above the bars and scrolls sideways; a wide screen has names on the left.
8. With reduced motion on, nothing slides; bars only change length.
9. Keyboard: arrow keys go between bars, Enter opens one. A screen reader reads Story instead of the picture.

### Sentences of Story
Made from the tool names and arguments, by code. No model writes them, so they cost nothing and cannot be wrong about what ran. "Market research searched the web for "Q4 market size"", "Customer voice could not run query_tickets", "Competitors finished: "Prices rose 6% on average."" (the first line of its answer). A tool without its own words: "used <tool>".

## Checked in DSH first

DSH has `packages/client/ui-trajectory` (`dsh-v0.3.0-rc.4`): a list by turn and a time overview. Ours was made after it and has the same parts. Its README tells of nested subtools, not of a line per subagent or of plain sentences. So there is nothing to take over; we extend our own.

## Approaches

1. **Extend our Trajectory data and draw it ourselves (chosen by the user).** Fits our look, no new library.
2. Buy affectUI Pro (249 dollars for one person) and change it. Its terms for code that others can read were not found.
3. Only improve the chart in Trajectory. Smallest, but people in the chat do not see it.

## Parts

| Part | What |
|---|---|
| `src/agents/branches.ts` (new, pure) | `Lane { id, name, colour, parentId, forkAt, joinAt?, bars, status }`. Joins bars, picks colours |
| `src/ui/trajectory/lanes.ts` (new, pure) | `Trajectory` to lanes: one turn for the chat, the whole chat for Trajectory |
| `src/ui/shared/BranchPicture.tsx` (new) | Draws lanes: `size` small or large, `onSelect`, selected bar. No chat or bot imports |
| `src/ui/trajectory/story.ts` (new, pure) | A record to a sentence; uses the words tools already have (`browserToolTitle`, `familyToolTitle` and the others) |
| `src/chat/tool-words.ts` (new, pure) | A tool call in words, for a bar and for a sentence |
| `LanesOverview.tsx`, `Story.tsx`, `TrajectoryView.tsx`, `TeamPicture.tsx`, `PanelTabs.tsx` | Show them |
| `src/workflows/run-lanes.ts` (new, pure) | A workflow run as lanes |
| `src/ui/shared/LinkedColumns.tsx`, `src/ui/bots/overview/bot-board.ts`, `BotBoard.tsx` (new) | The Agent Board |

## An agent such as Claude Code as brain

Asked by the user while this was built. Such an agent answers without a turn of the chat's own loop, so Trajectory showed nothing for these chats. Now:

- Each of its runs is a turn in Trajectory, with its steps as the chat's own (`buildTrajectory`).
- Its own helpers (Claude Code's `Agent` tool) and Agentry's subagents it started both get a line.
- **API:** the items of a run carry `timing`, from times that were stored already, and `parent_call_id`: the call that started the helper a step belongs to. Claude Code sends that mark; the API dropped it, so a helper's steps looked like Claude Code's own.
- Codex, Gemini CLI, OpenCode, Hermes and Pi: steps and times, without helpers of their own (their output does not name them).

## The look (changed after the user saw the first version)

The first bars were outlined boxes, many of them empty: "the look is still off". Now:

- Thinking is a thin line. An action is a solid block with an icon, and words where they fit.
- A line under everything shows how long an agent was there, also while it waits. Waiting is never drawn as work.
- Beside each name: a mark (works, done, failed, needs you), what it does now or the first line of its result, and its time.

## Motion

Lessons from transitions.dev (Jakub Antalik), with the times and curves of our own theme:

- New things come in slower (225 ms) than they leave; only named properties move, never `all`.
- A running bar grows for the whole second until the next tick; the time axis keeps room ahead and moves only now and then.
- A new sentence opens its own room and fades in; a new line draws itself from its start.
- State is never shown by movement alone: there is a word or a mark too.
- Reduced motion: everything changes at once.
Works the same in the web app and the desktop app.
`FlowGraph.tsx` is removed when nothing uses it.

## Steps

1. Lanes and the picture, in Trajectory.
2. Story.
3. The small picture in chats, and the Tasks tab.
4. **Workflow runs:** the same picture over the steps of a run (`WorkflowStep` has start and end), above today's list.
5. **Agent Board:** the bots Overview can show as a board: bots, their chats of today, and the files those chats made, joined by lines. Colour says needs you, working or failed. Only real data; bots without work today are last.

## Tests

- Lanes: two at the same time, one inside another, one that failed, one still running, one never joined, no times, 200 steps joined to bars.
- Story: a sentence for each family of tools, and one for an unknown tool.
- Picture: click and keyboard open the right step; more than six lines.
- A live chat with a fake model and three subagents, on a phone size and a wide screen, light and dark; screenshots to the user.

## Not now (goes to the backlog when built)

- Kanban cards and published sites on the Board: a card belongs to a saved agent, not to a bot.
- **Checkpoints** (go back to a point and try again): the API has no such call yet.
- How full each agent's memory is, as a bar: tokens are known, the model's limit is not known for every model. The number is in details.
