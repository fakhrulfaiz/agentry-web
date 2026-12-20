# Agentry logo concepts (2026-12-20)

These are first drafts. Each concept has a full mark (`concept-N-<name>.svg`, 512x512, ink and accent) and a single-colour cut (`concept-N-<name>-mono.svg`). The mono cut has heavier strokes and fewer parts so it stays readable at 16px and works as a tray icon. `preview.html` shows them all on light and dark, at 512/64/32/16, as a rounded-square app icon, as a circle and tray icon, and beside "Agentry". The wordmark is live text in `Inter, system-ui`. It is not outlined, so outline it once the font is final.

## Concepts

1. **Crew.** One lead node joined to three smaller nodes: you directing a small team of agents. It is built from four circles and three round-capped lines. *Weakness:* node-and-edge graphs are common in AI and "network" branding, so it is the least ownable of the five.
2. **Board.** Three rounded Kanban columns, with one amber card lifted at the top as work moves across. It is built from four rounded rectangles. *Weakness:* at small sizes it reads as a bar chart or analytics app, and it describes only one feature.
3. **Arch.** An "A" drawn as an arched doorway, with the crossbar as a threshold. The idea is "entry", a calm place you step into. It is built from one stroked arch and one bar. *Weakness:* it is soft and generic. Without the accent it is a plain rounded A, and it can read as a magnet or a horseshoe.
4. **Caret.** A rounded "A" that is also a prompt caret (`^`), with a dot where the crossbar would be. The dot is the person (or the active agent) inside the workspace, like a cursor waiting. It is built from one round-joined chevron stroke and one circle. *Weakness:* the A-chevron shape alone is close to many "A" marks. The amber dot carries the identity, and at 16px the dot becomes ink.
5. **Orbit.** A rounded square (your workspace, or a sandbox computer) with an agent circling it on an open ring. It is built from a rounded rectangle, an arc and a circle. *Weakness:* it reads as "record", "camera" or "settings", and the meaning needs explaining.

## Recommendation: 4, Caret

It is the only concept that is both a letter (A for Agentry) and a product idea (a prompt and a cursor, someone directing work). It has the simplest geometry (two shapes), so it holds up best at 16px, in one flat colour and in a circle. It also sits naturally next to the wordmark as the "A". If the team wants the "small team" idea to show more, Crew (1) is the runner-up.

## Suggested palette

This keeps the current deep blue as the brand ink and adds one warm accent. Amber is the complement of the blue, so the dot stands out without a second blue.

| Role | Light | Dark |
| --- | --- | --- |
| Mark ink / brand | `#19398d` (current primary) | `#8fa9e6` (one step lighter than the current dark primary `#6a8dd8`, so a small mark keeps its contrast on near-black) |
| Accent (dot, highlights) | `#f2b54b` | `#f2b54b` |
| App icon background | `#19398d` | `#0f1c42` (the blue darkened toward the dark-mode surface) |
| Mark on icon | `#f5f7fc` (cool paper) | `#dfe7fa` |
| Tray (single colour) | `#111111` | `#ffffff` |

Use the accent only in the mark and for small highlights (focus, a "working" dot). Do not use it for large surfaces, so the app stays calm and blue-led. At 32px and below, use the `-mono` file.
