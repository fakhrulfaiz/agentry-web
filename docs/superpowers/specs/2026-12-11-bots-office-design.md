# Bots Office (MVP) — Design

## Intent
Add a simple 3D “Office” view for bots, inspired by Hermes desktop’s Office layout, so users can see their bots in a room with status at a glance. This is an MVP for future iteration.

## Goals
- Show bots in one office room with a layout close to Hermes office (desk grid, partition/door, rest area, CEO corner zone).
- Represent each bot as its own simple shape (no person/human models), with name and status.
- Click a bot to open its chat.
- Web-native (Next.js) using three.js; no desktop-only APIs.

## Non-goals / anti-goals
- No Hermes GLB/person assets, no rigged characters, no city/bank/showroom, no walk mode/collision/mission system.
- No new backend/API; uses existing bot roster/status.
- Not a pixel-perfect copy of Hermes visuals.

## Constraints
- Hermes desktop is MIT-licensed (fathah/hermes-desktop); layout/code may be adapted with attribution where copied/adapted. Do not copy Hermes GLB/fonts/assets.
- agentry-web: Next.js app router, astryx/StyleX UI, client components for browser-only 3D. Keep 3D isolated.
- No Co-Authored-By / AI attribution in commits.

## Approach (chosen)
Port the *layout structure* from Hermes `office3d/layout.ts` (desk grid, divider door, CEO corner) and render with simple Three.js primitives in `@react-three/fiber`. Bots are simple geometric “mascots” (shape/color derived from bot id) instead of person models. Status comes from `useBotRoster()` (`statusByRoomId`): working = gentle pulse/bob, needs you = amber marker, paused = muted, available = idle.

Alternatives considered:
- 2D DOM/SVG office: simpler deps but less aligned with “port office / three.js” and harder to evolve toward Hermes-like 3D.
- Full Hermes scene port: too large for MVP and pulls in assets/complex systems.

## Design
- Route: `app/(app)/bots/office/page.tsx` (dynamic), renders `BotsOfficePage`.
- Entry: “Office” button/link on Bots page header.
- `BotsOfficePage` (`src/ui/bots/BotsOfficePage.tsx`): uses `useBotRoster()`; shows loading/error/empty states; renders office canvas.
- `BotsOfficeScene` (`src/ui/bots/office/BotsOfficeScene.tsx`, client-only via `next/dynamic` ssr:false): R3F `<Canvas>` with lights/camera; room floor/walls/partition/CEO zone; desks placed by ported layout; bot markers placed at desks (or rest spots when paused/idle optional later — MVP places bots at assigned desks). Name label above shape. Click selects/navigates to `chatHref(bot.id)`.
- `office/layout.ts`: small layout constants adapted from Hermes (coordinates simplified as needed) with MIT attribution comment.
- Bot shape/color: deterministic from bot id (reuse/align with existing bot visual identity where easy; otherwise small local palette/shape pick).

## Config / deps
Add exact-version deps: `three`, `@react-three/fiber`, `@react-three/drei`, dev `@types/three`. Install with pnpm. No env/CSP/API changes.

## Left to builder
- Exact desk spacing/camera framing tuned to look good in our page.
- Small visual polish (labels, hover) within MVP scope.
- Confirm package versions compatible with React/Next 16.
