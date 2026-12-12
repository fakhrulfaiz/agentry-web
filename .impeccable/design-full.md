---
name: Agentry
description: A familiar, quiet chat desk for working with your own agents and bots.
colors:
  signal-blue: "#2563eb"
  signal-blue-dark: "#3b82f6"
  signal-blue-ink: "#2563eb"
  signal-blue-ink-dark: "#60a5fa"
  signal-blue-wash: "#e0f2fe"
  signal-blue-wash-dark: "#1e3a8a"
  paper: "#ffffff"
  paper-dark: "#171717"
  card: "#ffffff"
  card-dark: "#262626"
  desk-surface: "#f9fafb"
  desk-surface-dark: "#1f1f1f"
  muted-fill: "#f3f4f6"
  muted-fill-dark: "#262626"
  hairline: "#e5e7eb"
  hairline-dark: "#404040"
  hairline-strong: "#d4d4d4"
  hairline-strong-dark: "#525252"
  ink: "#262626"
  ink-dark: "#e5e5e5"
  ink-soft: "#4b5563"
  ink-soft-dark: "#a3a3a3"
  success: "#198100"
  warning: "#ffce2f"
  error: "#c9303a"
  tile-blue: "#3b82f6"
  tile-violet: "#8b5cf6"
  tile-green: "#22a06b"
  tile-orange: "#f97316"
  tile-pink: "#e5487f"
  tile-teal: "#0e9f9a"
  tile-amber: "#d4930b"
  tile-red: "#e5484d"
  tile-slate: "#7c8794"
typography:
  display:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif"
    fontSize: "1.8125rem"
    fontWeight: 600
    lineHeight: 1.2
  headline:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
  title:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
  code:
    fontFamily: "JetBrains Mono, ui-monospace, SF Mono, Menlo, Consolas, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  inner: "0.25rem"
  element: "0.375rem"
  container: "0.5rem"
  page: "0.75rem"
  full: "9999px"
spacing:
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "6": "1.5rem"
  "8": "2rem"
  "12": "3rem"
components:
  button-primary:
    backgroundColor: "{colors.signal-blue}"
    textColor: "{colors.paper}"
    rounded: "{rounded.element}"
  button-secondary:
    backgroundColor: "{colors.muted-fill}"
    textColor: "{colors.ink}"
    rounded: "{rounded.element}"
  button-ghost:
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.element}"
  text-input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.inner}"
  composer:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.container}"
  entity-card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.container}"
    padding: "16px"
  list-row:
    textColor: "{colors.ink}"
    padding: "14px 16px"
  icon-tile-md:
    rounded: "10px"
    size: "40px"
---

# Design System: Agentry

## Overview

**Creative North Star: "The Familiar Desk"**

Agentry should feel like a desk you already know how to use. The chat, the sidebar, the composer and the menus sit where claude.ai trained people to look for them. They are plain, readable and quiet, so nothing about the tool needs explaining. Familiarity comes first: novelty goes only to what Agentry adds (tool cards, subagents, sandboxes, bots), and even there the presentation stays calm.

The desk is mostly paper and hairlines: white or near-black surfaces, flat neutral greys, thin borders and one blue signal colour. Warmth comes from small, specific touches, never from decoration: a composer rounder than the fields around it, tinted icon tiles that give each agent, bot, skill and sandbox a recognisable face, and a gentle lift on cards you can act on. Density is moderate (14px body text on desktop, 16px on touch screens). Rows are used for long lists and cards for things you pick between.

The agent's work is the content, and the chrome recedes around it. Agentry rejects two looks outright: the gradient "AI glow" (purple-blue gradients, glowing orbs, sparkle decoration) and dashboard clutter (KPI walls, card-in-card admin templates).

**Key Characteristics:**
- Neutral paper and hairline surfaces in light and dark, with a single blue accent.
- Inter throughout and JetBrains Mono for code, with no display face.
- Small radii on controls and rounder radii only where conversation happens.
- Flat at rest, with a lift only in response to state.
- Colour hues kept for identity (icon tiles) and status, never for decoration.

## Colors

A neutral desk with one blue signal, plus a small set of identity hues kept inside icon tiles.

### Primary
- **Signal Blue** (#2563eb light / #3b82f6 dark): primary buttons, the selected state, focus, links and the hover border on actionable cards. It is the one colour that means "act here". Light mode is blue-600 because white button text needs 4.5:1 (5.2:1 here; blue-500 gave 3.7:1). Dark mode keeps blue-500 because its button text is near-black (5.7:1).
- **Signal Blue Ink** (#2563eb light / #60a5fa dark): the accent used as text or an icon colour. It is darker on light and lighter on dark so it keeps its contrast.
- **Signal Blue Wash** (#e0f2fe light / #1e3a8a dark): muted accent fills behind selected or highlighted items.

### Neutral
- **Paper** (#ffffff / #171717): the page body.
- **Card** (#ffffff / #262626): cards, popovers and the composer. In dark mode it sits one step above Paper.
- **Desk Surface** (#f9fafb / #1f1f1f): sunken areas such as sidebars, panels and section backgrounds.
- **Muted Fill** (#f3f4f6 / #262626): secondary buttons, chips and hover fills.
- **Hairline** (#e5e7eb / #404040): every border and divider.
- **Hairline Strong** (#d4d4d4 / #525252): emphasised borders and the scrollbar thumb under the pointer.
- **Ink** (#262626 / #e5e5e5): body text, kept just short of black for comfortable reading.
- **Ink Soft** (#4b5563 / #a3a3a3): secondary text, metadata and ghost buttons.

### Status
- **Success** (#198100), **Warning** (#ffce2f) and **Error** (#c9303a) come from astryx-neutral, with muted washes for their notice backgrounds. They are used only for real states (sandbox running or failed, approvals, errors).

### Identity hues
- **Tile hues** (blue, violet, green, orange, pink, teal, amber, red and slate; `src/ui/brand/palette.ts`): each one fills an icon tile at 16% with a 22% inner ring and keeps the full hue for the glyph. This mix works in both themes.

### Named Rules
**The One Signal Rule.** Signal Blue is the only accent in the chrome. Any other hue appears only inside an icon tile or as a status colour.

**Status and mascot colour (2026-12-05).** The One Signal Rule governs chrome. Theme status colours (accent for working, warning for needs you, success, error) may mark live state on bot rows, cards and dots, as dots and as the state word. A bot's own mascot colour may tint a panel where that bot is the subject (Overview cards, the roster), at the same 14 to 16% tint as an icon tile; never in chrome, buttons or links.

**The Theme-Only Colour Rule.** Every colour comes from a theme token (`brand.ts`, then rebuilt with `astryx theme build`) or from the tile palette. No raw hex in components and no `:root` overrides.

## Typography

**Body Font:** Inter (with -apple-system, Segoe UI, Roboto, Helvetica, Arial)
**Heading Font:** Inter (same stack)
**Code Font:** JetBrains Mono (with ui-monospace, SF Mono, Menlo, Consolas)

**Character:** one neutral, highly legible sans for everything, with hierarchy carried by weight and size rather than by a second family. The mono is kept for code, paths, ids and tool output.

### Hierarchy
- **Display** (600, 1.8125rem): page titles on top-level pages, used rarely.
- **Headline** (600, 1.5rem): section and dialog titles on large surfaces.
- **Title** (600, 1.0625rem): card titles and panel headers.
- **Body** (400, 0.875rem on desktop / 1rem on coarse-pointer screens under 1024px, 1.5): chat messages, descriptions and form text. Chat columns stay at or below about 760px.
- **Label** (500, 0.75rem): metadata, facts on cards, captions and badges.
- **Code** (JetBrains Mono): inline code, code blocks, tool arguments and output, ids.

### Named Rules
**The One Family Rule.** Inter is the only text face. Do not add a display or serif face for flavour.

**The Scale Is the Theme's Rule.** Sizes come from the astryx font-size tokens (`--font-size-*`), which already scale for touch screens and dynamic type. Never set a pixel font size.

## Layout

The app shell is the astryx `AppShell`: a collapsible left sidebar (pages, then chats grouped and ordered by the user's choice) and one main content area that scrolls on its own. Chat runs in a single centred column (new-chat content up to 760px). Settings and editors open as wide dialogs with a side section menu (`SectionNav`), and secondary detail opens in drawers with a Close button.

Spacing follows the astryx 4px scale (`--spacing-1` to `--spacing-12`); layout is built from `VStack`, `HStack`, `Layout` and `Center` gaps rather than margins. Long lists use bordered rows (`CardGrid layout="rows"` or `"compact"`) and choices use a card grid; `ViewToggle` lets the user switch where both make sense. On narrow screens grids collapse to one column, and `FlowGraph` stacks vertically.

### Named Rules
**The Thumb-Sized Rule.** On touch screens every control has a tap area at least 44px tall. The control keeps its drawn size, and an invisible hit area grows past it (`app/globals.css`, `pointer: coarse`). Side-by-side items grow only vertically so they never cover their neighbours.

**The Whole Label Rule.** Buttons never shrink (`flex-shrink: 0` in the theme). In a crowded row the text beside them wraps, and on a phone the row wraps.

**The Density Lives in the Theme Rule.** A roomier or tighter app is a theme change, never a gap or padding tweak on one page.

## Elevation & Depth

Flat by default. Depth comes from tone (Paper, then Desk Surface, then Card) and hairline borders, not from shadows. Shadows appear only when something floats (popovers, menus, dialogs) or in response to hover on a card you can act on. In dark mode the shadows also carry a faint inner white ring so edges stay visible.

### Shadow Vocabulary
- **Low** (`--shadow-low`): the hover lift on actionable cards.
- **Med** (`--shadow-med`): popovers and menus.
- **High** (`--shadow-high`): dialogs and drawers.
- **Inset states** (`--shadow-inset-selected`, `-hover`, `-error`, `-success`, `-warning`): 2px inner rings for selection and validation on fields and tiles.

### Named Rules
**The Flat-at-Rest Rule.** Nothing casts a shadow while idle except a surface that floats above the page.

## Shapes

Small, consistent radii throughout. Fields are the most squared, buttons a step rounder, and containers (the composer included) and dialogs rounder again:

- **Inner** (0.25rem): text inputs, text areas, selects and typeaheads. They sit one step below astryx's default for a quieter look.
- **Element** (0.375rem): buttons, chips and menu items.
- **Container** (0.5rem): cards, bordered lists and the composer.
- **Page** (0.75rem): dialogs and large panels.
- **Chat** (1rem): astryx's composer radius. Agentry overrides the composer to Container, so nothing uses this token by default.
- **Icon tiles**: 7, 10 and 14px corners at 28, 40 and 56px squares.

Borders are always 1px Hairline. Pills (`--radius-full`) are kept for status pills and avatars.

## Components

The feel sits between refined and soft. The base is restrained (hairlines, flat surfaces, small radii) and softened by friendly specifics (tinted icon tiles, the rounded composer, gentle motion).

### Buttons
- **Shape:** gently squared (0.375rem).
- **Primary:** Signal Blue fill with white text, at most one per view or dialog footer.
- **Secondary:** Muted Fill with Ink text, for the other choices in a footer.
- **Ghost:** no fill and Ink Soft text, filling on hover. This is the most-used variant, for toolbar and icon buttons.
- **Destructive:** used only to confirm deleting something.
- **Icon buttons stay icons.** They carry an accessible label and a tooltip, never a text replacement.

### Inputs / Fields
- **Style:** 1px Hairline border on Paper, 0.25rem corners.
- **Focus:** astryx's focus ring in the accent colour.
- **Error:** an inset error ring with a plain-words message below.
- **Composer:** the chat input is a larger rounded container (0.5rem) with model, effort, environment and attachment controls in its footer, and it is taller on the new-chat page.

### Cards / Containers
- **Entity card** (`src/ui/cards/EntityCard.tsx`): Card fill, 1px Hairline, 0.5rem corners and 16px padding, with an icon tile, a title, a description and a row of facts.
- **Lift** (`src/ui/shared/lift.ts`): on hover an actionable card's border turns Signal Blue, it gains the Low shadow and moves up 1px. There is no movement under reduced motion.
- **Rows:** bordered list rows, 14px × 16px padding (12px in compact), separated by hairlines.
- **Not live** (paused, ended): the entry sits on Desk Surface with its own status label. Don't fade it with opacity, because faded text fails contrast.

### Board and library pages
- **Board (Kanban):** full-height lanes on the muted fill with a status dot, uppercase name and count; cards show their moves as icons on hover or focus.
- **Library (Memory):** summary cards, then tabs, then one card per item (`EntryCard`).

### Navigation
- **Sidebar:** astryx `Sidebar` on Desk Surface with named rows for the pages you work in and then chats (bots in Bot mode). Above the profile, an icon row (`SidebarDock`) holds the five library pages in the same order in both modes, named on hover. The selected row is highlighted, hover menus sit on each row, and the scrollbar is hidden so rows keep their full width.
- **Section menus:** `SectionNav` sits down the side of wide editor and settings dialogs.

### Icon Tile (signature)
A rounded square tinted with one identity hue (16% fill, 22% inner ring, full-hue glyph) that gives every agent, bot, skill, sandbox and artifact a face. It comes in 28, 40 and 56px.

### Agent work cards (signature)
Reasoning rows, tool cards, subagent cards, approval and question cards, and the trajectory ledger. They are bordered, quiet containers inside the chat column that expand to show detail, using mono type for arguments and output and status colours only for real outcomes.

### Dialogs
Every form or confirm dialog uses `FormDialog`: a title with Close, the fields, then a footer with a note, Cancel and one action. Settings live in bordered `SettingList` rows with the control on the right.

## Do's and Don'ts

### Do:
- **Do** build every surface from astryx components and theme tokens, using StyleX only for layout glue.
- **Do** keep Signal Blue as the only accent in the chrome. Identity hues live inside icon tiles, and a bot's colour may tint panels about that bot.
- **Do** use bordered rows for long lists and cards for choices.
- **Do** keep surfaces flat at rest, using `liftStyles.card` only on cards the user can act on.
- **Do** honour reduced motion: entrances and lifts drop their movement, and durations come from the `--duration-*` and `--ease-*` tokens.
- **Do** meet claude.ai's conventions for chat, sidebar and composer placement.

### Don't:
- **Don't** use gradient "AI glow" decoration: no purple-blue gradients, glowing orbs or sparkles.
- **Don't** build dashboard clutter: no KPI walls and no cards nested inside cards.
- **Don't** use Anthropic's name, marks, licensed fonts or exact colours in Agentry's own brand.
- **Don't** write raw hex, pixel font sizes, `className` or inline `style` in components (the icon tile's computed tint is the documented exception).
- **Don't** add a second text family or a decorative display face.
- **Don't** remove information or turn icon buttons into text during a redesign.
