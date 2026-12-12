# Bots Office (MVP) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a simple 3D office view (`/bots/office`) that shows each bot as its own shape with live status, using a Hermes-inspired office layout but no Hermes person/GLB assets.

**Architecture:** A client-only React Three Fiber canvas renders one office room (ported layout constants) and one simple geometric marker per bot. Bot data/status comes from the existing `useBotRoster()` + `botRows()`; clicking a marker navigates to the bot chat. No backend/API changes.

**Tech Stack:** Next.js App Router, React 19, TypeScript, `three`, `@react-three/fiber`, `@react-three/drei`, existing agentry-web bot roster/UI.

**Spec:** `docs/superpowers/specs/2026-12-11-bots-office-design.md`

## Global Constraints

- No Hermes GLB/person assets, no rigged character models, no city/bank/showroom/walk mode/collision/mission system.
- Use our own simple bot-shape MVP assets (Three.js primitives).
- Hermes desktop is MIT-licensed; if layout code/constants are adapted, include a short attribution comment.
- No API/backend changes; use existing `useBotRoster()` / bot status data.
- Exact dependency versions for `@astryxdesign`/StyleX remain unchanged; pin new deps to exact versions.
- No `Co-Authored-By` or AI attribution in commits.
- Keep 3D client-only (`'use client'`, no SSR for canvas).

## Review Focus

- `useBotRoster()` fails / signed out: page shows the existing banner/login behavior, not a blank/broken canvas.
- Zero bots / no rooms: office renders an empty room with the normal empty state (no crash).
- Many bots (> desk count): extra bots still render (overflow placement) rather than disappearing.
- Route works under `/bots/office` and is reachable from Bots page; click navigates to the right chat.
- No SSR/import crash from three/fiber (canvas loaded client-only).

---

### Task 1: Add 3D dependencies

**Files:**
- Modify: `package.json`
- Modify: `pnpm-lock.yaml`

- [ ] **Step 1: Add exact deps**

Run:
```bash
cd /home/mffaiz/code/agentry-web && export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm add three@0.183.2 @react-three/fiber@9.5.0 @react-three/drei@10.7.7 && pnpm add -D @types/three@0.183.1
```

- [ ] **Step 2: Verify install**

Run: `cd /home/mffaiz/code/agentry-web && export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm typecheck 2>&1 | tail -10`
Expected: typecheck passes.

- [ ] **Step 3: Commit**

```bash
git add package.json pnpm-lock.yaml
git commit -m "chore: add three.js deps for bots office"
```

### Task 2: Office layout and bot-shape helpers

**Files:**
- Create: `src/ui/bots/office/layout.ts`
- Create: `src/ui/bots/office/bot-shape.ts`
- Test: `tests/unit/bot-office-layout.spec.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest'
import { deskSeatForIndex, officeDesks } from '@/ui/bots/office/layout'
import { botShapeFor } from '@/ui/bots/office/bot-shape'

describe('bot office layout', () => {
  it('returns deterministic desk positions and overflow positions', () => {
    expect(officeDesks(2)).toHaveLength(2)
    expect(deskSeatForIndex(0)).toMatchObject({ x: expect.any(Number), z: expect.any(Number) })
    expect(deskSeatForIndex(20).z).not.toBeNaN()
  })

  it('maps a bot id to a stable shape/color', () => {
    const a = botShapeFor('bot_1', 'Alpha')
    const b = botShapeFor('bot_1', 'Alpha')
    expect(a).toEqual(b)
    expect(['box', 'capsule', 'sphere']).toContain(a.shape)
    expect(a.color).toMatch(/^#/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/mffaiz/code/agentry-web && export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm vitest run tests/unit/bot-office-layout.spec.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement minimal layout/helpers**

Create `src/ui/bots/office/layout.ts` with Hermes-inspired office constants (adapted, with attribution comment to MIT hermes-desktop `office3d/layout.ts`): room bounds, desk grid (`officeDesks(count)`, `deskSeatForIndex(index)` returning `{x,y,z,facing}` in world units), divider/door and CEO corner rectangles. Use simple coordinates (e.g. room ~18x18 world units) not canvas 1800-space.

Create `src/ui/bots/office/bot-shape.ts` exporting `botShapeFor(id: string, name: string): { shape: 'box' | 'capsule' | 'sphere'; color: string; accent: string }` deterministically (hash id).

- [ ] **Step 4: Run test to verify it passes**

Run: same vitest command.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/bots/office/layout.ts src/ui/bots/office/bot-shape.ts tests/unit/bot-office-layout.spec.ts
git commit -m "feat: add bot office layout helpers"
```

### Task 3: 3D office scene component

**Files:**
- Create: `src/ui/bots/office/BotsOfficeScene.tsx`
- Create: `src/ui/bots/office/BotMarker.tsx`

- [ ] **Step 1: Create `BotMarker.tsx`**

Client component rendering one bot as a primitive shape (`boxGeometry`/`capsuleGeometry`/`sphereGeometry`) at a given position, with a `@react-three/drei` `Text` name label and a status indicator (color/ring): `needs you` amber, `working` small bob animation via `useFrame`, `paused` muted opacity, `available/queued` normal. Props: `{ bot, status, position, onSelect }`.

- [ ] **Step 2: Create `BotsOfficeScene.tsx`**

Client component (`'use client'`) exporting default `BotsOfficeScene({ bots }: { bots: { id: string; name: string; status: RoomStatus; onSelect(): void }[] })`.
- `<Canvas>` with ambient + directional light, perspective camera.
- Room: floor plane, simple walls, divider with door gap, CEO corner outline, desk blocks from `officeDesks`.
- Map bots to desk positions (`deskSeatForIndex`) and render `<BotMarker>`.
- `OrbitControls` with limited zoom/pan.

- [ ] **Step 3: Verify typecheck**

Run: `cd /home/mffaiz/code/agentry-web && export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm typecheck 2>&1 | tail -10`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/ui/bots/office/BotsOfficeScene.tsx src/ui/bots/office/BotMarker.tsx
git commit -m "feat: add 3D bots office scene"
```

### Task 4: Page, route, and Bots page entry

**Files:**
- Create: `src/ui/bots/BotsOfficePage.tsx`
- Create: `app/(app)/bots/office/page.tsx`
- Modify: `src/ui/bots/BotsPage.tsx`

- [ ] **Step 1: Create `BotsOfficePage.tsx`**

Client component. Uses `useBotRoster()`; computes bot rows/status via `botRows()` (or same status logic) to get one status per bot. Renders header (title “Office”, back/link to Bots) + loading/error/empty states. Loads scene with `next/dynamic(() => import('./office/BotsOfficeScene'), { ssr: false })`. Passes bots with `onSelect` -> `router.push(chatHref(bot.id))`.

- [ ] **Step 2: Create route `app/(app)/bots/office/page.tsx`**

```ts
import { BotsOfficePage } from '@/ui/bots/BotsOfficePage'

export const dynamic = 'force-dynamic'

export default function BotsOfficeRoute() {
  return <BotsOfficePage />
}
```

(Use same auth pattern as other bots pages; `BotsDock`/layout is handled inside page or by bots layout as appropriate.)

- [ ] **Step 3: Add “Office” link/button in `BotsPage.tsx`**

Add a secondary button/link near “New bot”/“New department” that navigates to `/bots/office`.

- [ ] **Step 4: Verify typecheck and tests**

Run:
```bash
cd /home/mffaiz/code/agentry-web && export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm typecheck 2>&1 | tail -10
pnpm vitest run tests/unit/bot-office-layout.spec.ts 2>&1 | tail -10
```
Expected: PASS.

- [ ] **Step 5: Manual smoke**

Run web dev (already running) and open `/bots/office`; confirm room renders, bots appear, click navigates.

- [ ] **Step 6: Commit**

```bash
git add src/ui/bots/BotsOfficePage.tsx 'app/(app)/bots/office/page.tsx' src/ui/bots/BotsPage.tsx
git commit -m "feat: add bots office page"
```

### Task 5: Final verification

- [ ] **Step 1: Run typecheck**

Run: `cd /home/mffaiz/code/agentry-web && export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm typecheck`
Expected: PASS.

- [ ] **Step 2: Run targeted tests**

Run: `cd /home/mffaiz/code/agentry-web && export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH && pnpm vitest run tests/unit/bot-office-layout.spec.ts`
Expected: PASS.

- [ ] **Step 3: Update changelog**

Add unreleased entry for Bots Office MVP.

- [ ] **Step 4: Commit changelog (if separate)**

```bash
git add CHANGELOG.md
git commit -m "docs: note bots office MVP"
```
