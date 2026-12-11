---
name: Agentry
description: A familiar, quiet chat desk for working with your own agents and bots.
colors:
  signal-blue: "#19398d"
  signal-blue-dark: "#6a8dd8"
  signal-blue-ink: "#19398d"
  signal-blue-ink-dark: "#6a8dd8"
  signal-blue-wash: "#e3e8f6"
  signal-blue-wash-dark: "#1c2742"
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
  element: "0.5rem"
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

> **2026-12-08:** the palette, radii (0.375 / 0.5 / 0.75 / 1rem) and shadows changed to the user's tweakcn theme: deep blue `#19398d` (dark `#6a8dd8`), cool paper `#f3f5fb` beside a white sidebar, near-black secondary buttons, and raised primary, secondary and destructive buttons (an exception to Flat-at-Rest). `src/ui/theme/brand.ts` is the source of truth where this file differs.


# Design System: Agentry

<!-- impeccable:design-map -->
Name: Agentry
Colors: primary: signal-blue #2563eb; neutral: paper #ffffff; status: success #198100; identity: tile-blue #3b82f6; primary: signal-blue-ink #2563eb; primary: signal-blue-wash #e0f2fe (+18 more in the sidecar)
Fonts: Inter (display, headline, title, body, label); JetBrains Mono (code)
Spacing: 1 0.25rem, 2 0.5rem, 3 0.75rem, 4 1rem, 6 1.5rem, 8 2rem, 12 3rem
Radius: inner 0.25rem, element 0.375rem, container 0.5rem, page 0.75rem, full 9999px
North Star: "The Familiar Desk"
Rules:
- The One Signal Rule. Signal Blue is the only accent in the chrome.
- The Theme-Only Colour Rule. Every colour comes from a theme token (`brand.ts`, then rebuilt with `astryx theme build`) or from the tile palette.
- The One Family Rule. Inter is the only text face.
- The Scale Is the Theme's Rule. Sizes come from the astryx font-size tokens (`--font-size-*`), which already scale for touch screens and dynamic type.
- The Thumb-Sized Rule. On touch screens every control has a tap area at least 44px tall.
- The Whole Label Rule. Buttons never shrink (`flex-shrink: 0` in the theme).
- The Density Lives in the Theme Rule. A roomier or tighter app is a theme change, never a gap or padding tweak on one page.
- The Flat-at-Rest Rule. Nothing casts a shadow while idle except a surface that floats above the page.
Elevation:
- Low: --shadow-low
- Med: --shadow-med
- High: --shadow-high
- Inset states: --shadow-inset-selected
Don't:
- Don't use gradient "AI glow" decoration: no purple-blue gradients, glowing orbs or sparkles.
- Don't build dashboard clutter: no KPI walls and no cards nested inside cards.
- Don't use Anthropic's name, marks, licensed fonts or exact colours in Agentry's own brand.
- Don't write raw hex, pixel font sizes, `className` or inline `style` in components (the icon tile's computed tint is the documented exception).
- Don't add a second text family or a decorative display face.
- Don't remove information or turn icon buttons into text during a redesign.
Do:
- Do build every surface from astryx components and theme tokens, using StyleX only for layout glue.
- Do keep Signal Blue as the only accent in the chrome.
- (+4 more)
Map: src/ui/brand/palette.ts
Map: app/globals.css
Map: src/ui/cards/EntityCard.tsx
Map: src/ui/shared/lift.ts
Full: .impeccable/design-full.md (read a section when you need its detail)
