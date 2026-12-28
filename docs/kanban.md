# Kanban: a board your agents work from

The Kanban page (sidebar) is a standing board of cards. Chat mode's board holds the cards of your saved agents; Bot mode has its own board for your bots, with the same columns and moves.

A card is something you write and give to an agent or bot, and a dispatcher starts a chat for that agent when the card is ready. The agent works the card, then finishes it, asks you for help, or hands it to you to check. Every attempt is kept on the card, with a link to the chat it ran in.

It is modelled on Hermes' Kanban ("JIRA for AI agents"). It is different from asking an agent to delegate to a helper inside one chat: cards last, can wait on each other, can be blocked and picked up again, and leave a record.

## The columns

| Column | Meaning |
|---|---|
| Triage | A rough idea. Move it to To do when it is a real task. |
| To do | A real task that is not running yet, or is waiting on parent cards. |
| Scheduled | Held until a time you chose, then it moves to Ready by itself (To do if a parent is still open). |
| Ready | Assigned and waiting. The dispatcher starts it. |
| In progress | An agent is working on it now (its chat is linked in the drawer). |
| Blocked | The agent needs you, or the card failed three times. The reason is on the card. |
| Review | The agent's chat ended without it finishing the card. Check it. |
| Done | Finished. Its summary goes to the cards that depend on it. |

The archive button in the header adds an Archived column. Archive instead of deleting; only Triage or Archived cards can be deleted.

## Basics

1. **New card.** Give it a title and details, pick the agent, and choose where it starts: To do, Ready, or Triage. A card starting in Ready with an agent runs at the next dispatcher pass.
2. **Dispatch.** The dispatcher runs about once a minute. Dispatch runs it now.
3. **Filter.** The chips under the title show one agent's cards, with counts. The search box finds cards by words in their title, details, labels, comments and results; the list beside it shows one label.
4. **Open a card.** Click it to see its details, runs, and comments. Change the title, details, priority (higher runs first), labels, due day, agent, or parents, then Save. Of cards with the same priority, the one due first runs first. A card past its day says Late; the day never starts or stops a card.
5. **Move a card.** Drag it to another column, use the icons that appear on the card, or the buttons in its drawer. Done asks for a summary, Block asks for a reason, Scheduled asks for a time. You cannot drop onto In progress: only the dispatcher starts a card.
6. **One card per agent.** An agent works one card at a time; its other ready cards wait their turn.

## Story 1: build a feature in order

You want a schema, then an API on top of it, then tests.

1. New card "Design auth schema", agent Builder, start in Ready.
2. New card "Implement auth API", agent Builder, start in To do. Open it and add the schema card as a parent.
3. New card "Write auth tests", agent Tester, start in To do, parent: the API card.

Only the schema card runs. When the Builder finishes it (it calls `kanban_complete` with a summary), the API card moves to Ready by itself, and the agent's first message includes what the schema card delivered. The tests card follows the same way.

If a card has a parent that is not Done, Ready is refused and the board says which parent. Reopening a finished parent (moving it out of Done) sends its Ready children back to To do.

## Story 2: a pile of independent work

Create one card per item (translate a page into three languages, summarise ten calls), assign them to the agents that fit, and start them in Ready. Each agent drains its own cards one at a time while the agents run side by side. Filter by agent to watch one agent's lane.

## When an agent needs you

The agent calls `kanban_block` with a reason and the card moves to Blocked, showing the reason. Open it, answer in a comment (the next run reads your comments), then press Ready. The dispatcher starts the agent again with your answer in its first message.

## Coding cards

Choose a coding tool (Claude Code, Codex) as the Assignee instead of an agent, and pick the Sandbox it runs in; Ready needs the sandbox. The tool runs directly with the card's title, details, finished parents and your comments; no model is called. It runs when the sandbox is free, until then the card says "Waiting for <sandbox>". An answer puts the card in Review (never Done by itself); a plan limit, sign-out or Stop blocks it with the reason. Coding cards are on the Chat board only.

In Review or Blocked the drawer shows the Result and changed files; write what should change and press **Send back**: the next run continues the same session with only the new comments. **Done** starts with the answer's first paragraph as the summary. Send back works for agents' cards too (a new chat with the comments).

## Review

If the agent's chat ends without finishing or blocking the card, it lands in Review. Open the chat from the run list to see what happened. Press Done (with a summary) if it is good, or Ready, with a comment saying what to change, to send it back.

## When a card stops

- **Blocked with "failed 3 times":** starting or running the chat failed three times in a row; the last error is in the reason. Fix the cause (for example the agent's sandbox) and press Ready.
- **Blocked with "agent_missing":** the assigned agent was deleted. Pick another agent and press Ready.
- **A card stuck In progress after the API restarted:** the API puts it back to Ready on startup.

## In the Office

A running card whose chat asks you something or wants an approval says **Needs you**, with **Answer** to open that chat; in Bot mode the bot also needs you in the Office, the Inbox and the Overview. It stays under In progress and goes on once you answer.

The Office (Bot mode) draws your bots' cards on a wall: To do (triage, to do, scheduled), Ready, In progress, Blocked, Review and Done, five cards per column and the full count in the header. Click a card to open its drawer; click the rest of the wall, the Kanban button in the bar or the Review tray for the Kanban panel (cards by column, New card, Open board). A bot that starts a card walks to the wall, takes it and carries it to its desk; it carries a card that goes to Review to the Review tray; one that goes anywhere else (Done, Blocked, To do) goes back to the wall. The wall changes when the bot gets there (a card stays in Ready until the bot takes it, and In progress until the bot brings it back), even if the work took only seconds; only the scene waits. A card already running when you open the Office is simply in the bot's hands; with reduced motion nobody walks. "Give a card" in a bot's chat opens New card with that bot chosen.

## Notes

- Cards belong to you; other people never see them.
- Not built yet: AI triage that splits a card into several (move triage cards to To do by hand), several boards, attachments, a live stream instead of the 6 s refresh, and agents creating or linking cards themselves.
