# Create form for Slides and Website (2026-12-15)

User's decision (2026-12-15): the Artifacts tiles must be a real flow, not a prefilled prompt. A short start form with a topic and a style; the style reaches the model as a design brief; the page builds live in the canvas.

## Decisions (made by Claude)

- The form lives on the new-chat page, because the chat (and its canvas) does not exist until the first send. `/?create=slides|website` shows the form instead of the greeting and the composer; the canvas opens by itself once the page starts being written (live canvas, already built).
- The style is sent as a visible second line of the first message (`Style: <name>. <brief>`), so nothing is hidden from the person and the model gets real design direction. Briefs live in one place, `src/artifacts/styles.ts`.
- Docs and Data tiles keep opening the seeded message until their canvases exist (parts 2 and 3).

## Form

- Slides: Topic (text, required), Slides (chips 3, 5, 8, 12; default 5), Style (chips with three colour swatches), Create.
- Website: What it is for (text, required), Style, Create.
- Styles (id, name, swatches, brief): Minimal (white, wide margins, one accent colour, thin type), Bold (high contrast, very large type, heavy weights), Dark (near-black, one glowing accent, light type), Warm (cream, serif headings, earthy colours), Playful (bright colours, rounded shapes, friendly type), Corporate (clean blue and grey, tidy grid, sans type). Each brief is one or two sentences of concrete design direction including a suggested Google Font pair.
- No explanatory copy; labels only. Create is disabled until the topic is filled. Enter in the topic field creates. Remember the last style in this browser (`useStoredChoice` in `src/ui/shared/FilterChips.tsx` or similar).
- First message text: slides `Make {n} slides about {topic}.` and website `Build a website for {topic}.` then the style line.

## Tasks (web only, `~/code/agentry-web`)

- [ ] `src/artifacts/styles.ts` (the six styles) and `src/artifacts/create.ts`: `createMessage(kind: 'slides'|'website', topic: string, styleId: string, count?: number): string`; unit tests for the text.
- [ ] `src/ui/chat/CreateForm.tsx` (astryx; reuse `IconTile`/chips patterns), shown by `NewChat.tsx` for `?create=`; sending uses the same path as the composer's first message.
- [ ] `ArtifactsPage.tsx`: Slides and Website tiles go to `/?create=slides|website`; update `seed.ts`/tests; CHANGELOG; AGENTS.md reusable list only if the form is generic.
- [ ] Component test: fill, pick a style, Create sends the expected first message. `pnpm typecheck`, `pnpm test`, commit.
