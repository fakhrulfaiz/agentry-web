# Office redesign: a place to run the team from

Approved by the owner 2026-12-13 (in chat, as proposed).

## Why
The Office is mostly empty floor, working bots are tiny in a far corner, their bubbles and tags cover each other, it still looks like Hermes, and it shows neither departments nor Kanban work.

## Goals
1. **New room.** The scene fills the page with small floating controls and no instruction text. Desks are at the front. Agentry's own colours, in light and dark.
2. **Department areas.** Each department has its own rug, sign and group of desks; bots without one share an open area.
3. **Readable bots.** A tag is a status dot and the name. The bubble (and the state in words) shows for a bot that needs you, or on hover.
4. **Kanban wall.** A large live board replaces the team board. Click a card to open it; give a card to a bot from its panel. A bot carries its card to its desk and drops it in a Review tray when done.

## Non-goals
Mini-games, more decoration, group meetings, API changes.

## Anti-goals
Anything only reachable by mouse in 3D: the board, its cards and the controls also work from normal buttons. Motion when reduced motion is asked for.

## Approaches
- **Re-lay the existing three.js room (chosen).** Keeps the movement, chat, stations, racks, stands and walk mode; replaces geometry, palette and page frame.
- New 2D floor plan: readable, but throws away walk mode and the mascots in 3D.
- New engine or model pack: best looks, large download, and again someone else's style.

## Decisions
- Room is wide, not square (1880 × 1220 canvas units). North: the Agentry bot's glass office, the Kanban wall, the Review tray, published sites. Front: desks. East: lounge. Low partition and low south wall so nothing hides bots.
- 21 desks (7 × 3) besides Agentry's. A department stays on one row when it fits, else it continues on the next.
- Light theme follows the clock gently; dark theme always has the evening look. The background is the page's own colour: lawn, street, trees and sky go.
- The meeting table, the Agentry office's couch and TV, and the first-visit tour go. Shortcuts are behind a `?` button. The minimap shows in walk mode only.
- The wall's columns: To do (triage, to do, scheduled), Ready, In progress, Blocked, Review, Done. Only bots' cards, as on Bot mode's board.
- A card that was already running when the Office opens is simply in the bot's hands; only changes seen live cause a walk.
- Card dialogs are shared with the Kanban page (one hook), with no bot imports.

## The room grows (owner, 2026-12-13)
Adding bots, departments, servers or sites expands the Office instead of hitting a limit.
- The room gets deeper toward the front; its width and everything along the back wall stay where they are, so nothing already placed jumps.
- Up to 21 bots, 10 servers and 4 sites it is today's size. Past that: a new desk row per 7 desks, a new rack row per 2 servers, and extra site stands in a line along the front. The lounge gets more seats with the depth.
- The depth is the largest any of them needs. It shrinks back when they go. The camera moves back to fit, unless the person has moved it.
- A department stays together on a row when it fits; a new row is added before a department is split, unless it has more than 7 bots.
- No bot, server or site is left out of the room, so Find no longer has a "not shown" line.
