# Office Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Office a readable, full-page room with department areas and a live Kanban wall.

**Architecture:** Keep the react-three-fiber scene and its pure, tested helpers (layout, routing, sim). Re-lay the geometry first, then the look and page frame, then Kanban on top.

**Tech Stack:** Next.js, astryx, StyleX, three / @react-three/fiber / drei, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-13-office-redesign-design.md`

## Global Constraints
- No AI attribution anywhere (commits, comments). Commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`.
- Read `AGENTS.md`. Check `src/ui/shared` before building UI. Astryx components and tokens for page UI; raw styles only inside drei `Html`.
- No description text in the UI: labels, controls, errors only.
- No new dependencies, no API changes, nothing fetched from another origin (CSP).
- `src/kanban` and `src/ui/kanban` import nothing from bots.
- Shell: `export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`. Do not touch the server on port 3000. No e2e runs.
- Only tests that protect real behaviour. Do not weaken a test to make it pass; tests pinned to old coordinates are replaced.

## Review Focus
- More bots than desks (21): extras work from the lounge, nothing crashes. (Task 1)
- A bot whose department was deleted: it sits in the open area. (Task 1)
- A card moves twice between two polls, or a bot finishes one card and starts the next at once: the bot does both walks and ends with the right hands. (Task 4)
- The Kanban list fails or the API has no Kanban: the Office still works, the wall is empty, its panel shows the error. (Task 5)
- A card with a very long title or an unknown status: it stays inside its column; unknown counts as To do. (Task 4)

---

### Task 1: Geometry, department desks and routes

**Files:** modify `src/ui/bots/office/{layout,decor-layout,racks,station-spots,routing,sim,colliders}.ts`, `OfficeMap.tsx`; create `src/ui/bots/office/desk-plan.ts`; tests `tests/unit/bot-office-{layout,routing}.spec.ts`, new `tests/unit/bot-office-desks.spec.ts`.

**Produces:**
```ts
// desk-plan.ts
export interface DeskGroup { id: string; name: string; botIds: string[] }       // '' id = open area, name 'Bots'
export interface DeskArea { groupId: string; name: string; x: number; y: number; w: number; h: number } // one rug per row segment
export function deskGroups(bots: readonly { id: string; departmentId: string | null }[], departments: readonly { id: string; name: string; position: number }[]): DeskGroup[]
export function planDesks(groups: readonly DeskGroup[]): { desks: { agentId: string; deskX: number; deskY: number }[]; areas: DeskArea[] }
// layout.ts
export const DESK_CAPACITY = 21
export function buildWorkstations(groups: readonly DeskGroup[], ceoId?: string | null): Workstation[]
// routing.ts
export const CORRIDOR_Y = 450
export function officeRoute(from: CanvasPoint, to: CanvasPoint): CanvasPoint[]   // the toDesk flag goes
export function visitRoute(from: CanvasPoint, bot: CanvasPoint): CanvasPoint[]
// decor-layout.ts
export const BOARD = { x: 830, width: 10.4, height: 3.2 }   // canvas x of its centre, world size
export const BOARD_SPOT = { x: 830, y: 150, facing: Math.PI }
export const TRAY = { x: 1190, y: 220 }; export const TRAY_SPOT = { x: 1190, y: 290, facing: Math.PI }
```

**Values (canvas units, SCALE 0.018 stays):**
- `CANVAS_W 1880`, `CANVAS_H 1220`. `toWorld` still centres the room.
- Agentry office x 30..400, y 30..400; glass on its south (y 400) and east (x 400); door gap in the **south** glass x 280..370. Desk (200, 170), seat 30 north of it facing south. Decor: two `sofaChair` at (110, 310) and (230, 310) facing the desk, plants in two corners. Couch, coffee table, TV go.
- Partition x 1420, door y 390..510 (centre 450 = the corridor).
- Desks: cell 165 wide, 7 columns, grid x 225..1380, each row centred on x 802. Row `deskY`: one row `[820]`, two `[690, 920]`, three `[590, 800, 1010]`. `deskX = cellLeft + 32`; seat as today (`deskX + 40`, `deskY - 36`, facing south).
- Area rect: its cells' span inset 8 each side, y from `deskY - 100` to `deskY + 70`.
- Lounge: beanbags (1530|1760, 330|600|870); centre (1645, 600); floor spots x 1475..1795 step 80, y 250..1010 step 85, at least 80 from beanbags and centre and 60 from (1485, 450). Couch (1460, 1100), pantry (1740, 1180). Entrance door centred on canvas x 1645 (export `OFFICE_DOOR_X` in world units), `ENTRANCE` y 1160, `LOBBY_Y` 1060.
- Racks: `x: 70 + (i % 2) * 75, y: 520 + floor(i / 2) * 110`. Stands: `x: 1280 + (i % 2) * 95, y: 120 + floor(i / 2) * 150`.
- Stations: skills (45, 1080), files (470, 110), schedule (470, 280), inbox/spend/replays/apps at y 110, x 1490/1595/1700/1805.
- Strolls: pick ten spots in the lounge, along the corridor and before the board, none inside furniture.
- `MEETING_TABLE` and `hasMeetingTable` go, with their collider and uses. Player spawn: canvas (830, 480) facing north.

**planDesks algorithm:** keep group order, cap at `DESK_CAPACITY` bots. First try first-fit: each group goes whole on the first row with room (rows of 7, at most 3). If any group does not fit, flow all bots in reading order, so a group may continue on the next row. One area per group per row.

**officeRoute:** region of a point is `ceo` (inside its glass), `lounge` (x > 1420), `desks` (y > 500), else `north`. Same region: `[to]`. Otherwise `exit(from)`, then `exit(to)` reversed, then `to`, where exit is: ceo `[(325, 350), (325, 450)]`; lounge `[(1485, 450), (1375, 450)]`; desks `[(x - 72, y), (x - 72, 450)]`; north `[(x, 450)]`. `visitRoute` is `officeRoute` to a spot beside the bot: 72 west of it, or in the lounge 70 toward x 1645.

- [ ] Write tests: groups keep `position` order, open area last, unknown department id → open area, empty departments omitted; two groups of 3 and 4 share one row with two areas that do not overlap; groups of 5 and 5 take two rows; 4 groups of 5 (20) fall back to flow with every bot seated once; 30 bots → 21 desks; no two desks overlap. Every route between two regions crosses the partition only within y 390..510 and the Agentry glass only within x 280..370 (check segments against `INTERIOR_WALLS` and `GLASS_WALLS` for every pair of: a desk seat in each row, a lounge seat, the Agentry seat, `BOARD_SPOT`, `TRAY_SPOT`, each stand). `REST_SEATS` ≥ 30, all distinct. All stations, racks, stands and desks lie inside the room. Keep the sim and collider behaviours, with new coordinates.
- [ ] See them fail, implement, see them pass, `pnpm typecheck`, commit.

### Task 2: The room's look

**Files:** modify `layout.ts` (palettes), `daylight.ts`, `SceneEnvironment.tsx`, `OfficeShell.tsx`, `Decor.tsx`, `decor-canvas.ts`, `furniture.tsx`, `Stations.tsx`, `ServerRoom.tsx`, `Showroom.tsx`, `Seasonal.tsx`, `CameraKeys.tsx`, `Player.tsx`, `BotAvatar.tsx`, `BotsOfficeScene.tsx`; create `DepartmentAreas.tsx`, `camera-fit.ts`, `src/ui/shared/use-is-dark.ts`; delete `Outdoors.tsx`, `public/office/{tree,street-light}.glb` (and their NOTICE lines).

**Produces:** `useIsDark(): boolean` (the `data-theme` attribute, else `prefers-color-scheme`; live; `AppFrame` uses the same rule). `fitCamera(aspect: number): { position: [number, number, number]; target: [number, number, number] }`. `daylightAt(hour: number, isDark: boolean): Daylight`.

- Light palette: floor `#e6ebf5`, walls `#f6f8fd` / `#eceff8`, frames and dark metal `#26304a`. Dark: floor `#202840`, walls `#2c3654` / `#313c5e`. A deep-blue `#19398d` skirting band (0.5 tall) on the north, east and west walls. Background: page colour, light `#f3f5fb`, dark `#12172a`; no `Sky`, no lawn; fog the same colour. Ground: one large plane in the background colour that receives shadow.
- Light theme level never under 0.7; dark theme uses the dark palette at any hour, with lamps and screens brighter.
- Furniture tints: desks `#f4f6fb` (dark `#8fa0cc`), chairs `#19398d`, beanbags from `HUES`.
- Walls: north, east, west 3.8; south 0.35 with the door gap; partition 0.9 with a planter look; glass 1.6.
- Department rugs: `HUES` in a fixed order by area group, about 22% over the floor; the open area is neutral. A sign per group (first segment only): a low plate lying at the rug's front edge, leaned toward the camera, name in 700 Inter, readable at the default view.
- Portraits stay on the east wall (at most six). Clock stays, on the north wall east of the board. Old team board, bookshelves beyond one, lawn items go.
- Mascots and the player are 1.35× bigger. Tag: dot and name only, theme tokens for colours; bubble, state words and computer note when `isCalling` or hovered (hover the bot or its desk). A hovered or calling tag is above others. Rack names show on hover only.
- Camera: fov 35, about 45° down, centred, as close as keeps the room's eight corners (floor and 3.8 high) inside 0.96 of the view; refits on resize until the person moves the camera. Max distance 80.
- [ ] Tests: `fitCamera` keeps all corners in view at aspects 0.6, 1.3, 1.8, 2.4; `daylightAt` in dark is the same palette at noon and midnight; light is never under 0.7.
- [ ] Implement, `pnpm typecheck`, `pnpm test`, commit.

### Task 3: The page frame

**Files:** modify `src/ui/bots/BotsOfficePage.tsx`, `OfficeFinder.tsx`, `OfficeMap.tsx`; create `OfficeToolbar.tsx`, `OfficeShortcuts.tsx`; delete `OfficeTour.tsx`; test `tests/component/office-toolbar.spec.tsx`.

- The scene fills the whole slot (`BotDock` without `scrollContent`, no padding, border or max width).
- Floating top-left bar on the card surface: `PageTitle` "Office", then icon buttons with tooltips: Walk (pressed state), Find, Sound (pressed state), Shortcuts (`?`). When bots wait: a button "1 needs you" / "N need you" that does what the N key does.
- Shortcuts opens an `OfficePanel` with key and action rows. The overflow line moves to the bottom of Find. The N key with nobody waiting shows "Nobody needs you" for 3 s in the bar (`role="status"`).
- Minimap only in walk mode, drawn from the layout constants, theme colours, right proportions.
- Empty state: an `EmptyState` over the room with a New bot action (use whatever the Overview's New bot does).
- [ ] Tests: the needs button shows the count and fires; Walk shows pressed. Implement, typecheck, test, `CHANGELOG.md` under a new `## Unreleased` heading, commit.

### Task 4: Kanban helpers and shared card dialogs

**Files:** create `src/ui/kanban/use-card-layer.tsx`, `src/ui/bots/office/kanban-wall.ts`; modify `KanbanPage.tsx`, `CardDialogs.tsx`, `sim.ts`; test `tests/unit/bot-office-kanban.spec.ts`.

**Produces:**
```ts
// use-card-layer.tsx: CardDrawer + NewCardDialog + MoveDialog wired to a board; KanbanPage uses it too
export function useCardLayer(o: { board: KanbanState; cards: readonly KanbanCard[]; agents: readonly OAIAgent[]; tools?: readonly CodingTool[]; isAssigneeRequired: boolean }): {
  open(cardId: string): void; create(assignee?: string): void; move(card: KanbanCard, action: DragAction): void; layer: ReactNode }
// kanban-wall.ts (pure)
export const WALL_COLUMNS: readonly { id: 'todo'|'running'|'blocked'|'review'|'done'; label: string; statuses: readonly KanbanStatus[] }[]
export interface WallCard { id: string; title: string; hue: HueName | null }
export interface WallColumn { id: string; label: string; count: number; cards: WallCard[] }   // at most 5 cards shown
export function wallColumns(cards: readonly KanbanCard[], hueOf: (botId: string) => HueName | null): WallColumn[]
export function wallCardAt(columns: readonly WallColumn[], u: number, v: number): string | null // u, v from the top left, 0..1
export function drawWall(ctx: CanvasRenderingContext2D, columns: readonly WallColumn[], isDark: boolean): void // 2080 × 640
export interface CardWalk { botId: string; kind: 'take' | 'review' | 'return' }
export function cardWalks(before: readonly KanbanCard[] | null, after: readonly KanbanCard[]): CardWalk[]
// sim.ts
export interface Errand { spot: BotSeat; linger: number; then?: 'take' | 'drop' }
export function sendOnErrand(state: BotSimState, spot: BotSeat, linger?: number, then?: 'take' | 'drop'): void // queues after a running errand
// BotSimState gains: isCarrying: boolean; errands: Errand[]
```
- `cardWalks`: `before === null` → none. Into `running` → take. Out of `running` to `review` → review; to anything else → return. Drops come before takes for the same bot. A running card that changed bot: return for the old, take for the new. A card gone while running → return.
- `then` applies on arrival. When the queue is empty the bot goes to its current seat.
- `NewCardDialog` gets `assignee?: string`, the choice it opens with.
- [ ] Tests for each rule above, `wallCardAt` agreeing with the drawn rectangles (share one rectangle function), unknown status → To do, more than 5 cards → count stays full, and the sim doing drop then take and ending seated and carrying.
- [ ] Implement; existing Kanban component tests still pass; commit.

### Task 5: The wall, the tray and the panel

**Files:** create `KanbanWall.tsx`, `KanbanPanel.tsx`; modify `BotsOfficePage.tsx`, `BotsOfficeScene.tsx`, `BotAvatar.tsx`, `MascotRig.tsx`, `OfficeChat.tsx`, `OfficeToolbar.tsx`, `decor-canvas.ts`; test `tests/component/office-kanban-panel.spec.tsx`; docs `CHANGELOG.md`, `AGENTS.md` (component list), `docs/kanban.md` (one short section).

- `useKanban()` in the page; only cards assigned to a current bot. Wall redraws only when the drawn content changes. A click on a card opens its drawer; elsewhere on the wall opens the panel. The wall and the tray are also places for E in walk mode.
- Tray: a small desk tray with a "Review" sign and count (amber when > 0) and up to five stacked sheets; click opens the panel on Review.
- `KanbanPanel`: `OfficePanel` titled Kanban, the columns as groups of cards (title, bot name, blocked reason), each opening its drawer; New card; a link "Open board" to `/bots/kanban`; the board's error in a `Banner`. Toolbar gets a Kanban button that opens it.
- `OfficeChat` gets a "Give a card" button → `create(bot.id)`.
- A carrying bot holds a white card in front of its body. With reduced motion no walks: hands follow the running cards.
- On first load, bots with a running card start carrying.
- [ ] Tests: the panel lists a blocked card with its reason and opens it; an error shows the banner; Give a card calls back with the bot's id.
- [ ] Implement, typecheck, full test run, commit.

### Task 6: Look, tune, finish (main session)
- [ ] Mock Kanban routes, if needed, stay in the scratchpad script (route interception), not in the repo.
- [ ] Screenshots: light, dark, walk mode, 4 departments, 25 bots, a bot that needs you, narrow window. Fix what looks wrong.
- [ ] One review of the whole branch, fixes, `pnpm build`.

### Task 7: The room grows (before Task 6)

**Files:** `src/ui/bots/office/{desk-plan,layout,decor-layout,racks,routing,sim,colliders,camera-fit}.ts` and the components that read the room's depth; tests `tests/unit/bot-office-{desks,layout,routing,look}.spec.ts`.

**Produces:** `roomDepth(need: { deskRows: number; racks: number; stands: number }): number` in canvas units, at least `CANVAS_H` (1220).

- `toWorld` keeps its fixed origin, so every existing coordinate stays. Only the front edge depends on the depth: floor, side walls, south wall and door, entrance, partition, lounge seats, map, colliders, walk and camera bounds, `fitCamera(aspect, depth)`.
- Up to three desk rows keep today's positions; each further row adds 240. `DESK_CAPACITY`, `SHOWN_RACKS` and `SHOWN_STANDS` go as limits.
- [ ] Tests: 0, 21, 22 and 60 bots all get a desk with none overlapping and all inside the room; 11 and 30 racks and 12 stands are inside the room and clear of desks, lanes and each other; a resting seat for each of 60 bots; routes still use only the door gaps at the larger depth; `fitCamera` keeps every corner in view at depths 1220 and 2600; depth returns to 1220 when the extras go; a department of 7 or fewer is never split.
- [ ] Implement; screenshots with 25 and 60 bots; typecheck, tests, `CHANGELOG.md`, commit.
