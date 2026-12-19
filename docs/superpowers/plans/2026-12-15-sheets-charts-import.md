# Sheets part 2: Excel import and charts (2026-12-15)

User's decision (2026-12-15): "build first sheets" = finish Sheets before Data. Part 1 (`2026-12-15-sheets-canvas.md`) is built: blank sheet, typing, formulas, agent writes and edits cells, xlsx/csv download. Missing: opening an existing Excel/CSV file, and charts (Univer's own charts are Pro, so ours are separate and free). Publish for sheets stays out. Data (talk to your data, dashboards) is a separate later project.

## Decisions (made by Claude)

- **Import**: a canvas header action "Import" (menu: Excel (.xlsx), CSV (.csv)) opens a file picker; the file is read in the browser with `exceljs` (already a dependency, loaded only when used), converted to our JSON workbook (`src/chat/sheet-import.ts`: sheets, cell values, formulas as `=...` text, column widths, bold, frozen rows; limits from `parseWorkbook`: 5 sheets, 2000 rows, 52 columns, 256 KB; anything over is cut with a clear notice listing what was dropped), then saved through the existing autosave path as the person's edit (so it becomes a new stored version) and shown in the grid. Never sent anywhere else. Errors (not a spreadsheet, password protected, too big) show in a Banner.
- **Charts** live in the workbook JSON: each sheet gets an optional `charts` list, max 6 per sheet: `{ "type": "bar"|"line"|"area"|"pie", "title": "Spending", "range": "A1:C6" }`. The range's first row is the series names and its first column the labels; every other column is one series (pie uses the first series only). Values are the *computed* values (formulas calculated by Univer), read from the live editor through the existing `SheetControl`.
- **Charts view**: the sheet canvas header gets a segmented switch **Sheet | Charts** (only when the sheet has charts, or after "Add chart"). Charts view shows the charts as a responsive column of plain chart cards (title, chart; no card-in-card, no KPI wall); the grid stays mounted but hidden so nothing is lost. "Add chart" opens a small `FormDialog` (type chips, range text field pre-filled from the current selection when Univer can give it, title) and saves into the JSON; each chart has a remove action. Charts are edited by the person here and by the agent through `edit_cells` (below).
- **Chart library**: Recharts (MIT; check the licence and that it supports React 19; exact version), loaded only with the Charts view (dynamic import). Colours from the theme tokens (Signal Blue first, then the tile palette in `src/ui/brand/palette.ts`), no gradients, no glow, light gridlines, tabular numerals, labels directly on the chart where short (read the `dataviz` skill before drawing the first chart). Same look in dark mode.
- **Agent**: `edit_cells` gains an optional `charts` argument (the sheet's whole chart list; replaces it; `[]` clears) and `cells` becomes optional (one of them is required), so the model builds data and a chart in one call. No new tool (the prompt-size budget is tight). The per-turn hand-edit note and `show_app` format text stay as they are except for one short mention of `charts`.
- **Export**: the xlsx download does not include charts in v1 (say nothing in the UI; list it in CHANGELOG as known).
- Out of scope: charts inside the grid, chart styling options, importing charts, Publish for sheets.

## API (`~/code/dsh-agents-api`)

- [ ] `src/sheet-workbook.ts`: `charts` per sheet (validate type, title <= 80 chars, A1 range of at most 2000 rows and 52 columns that is a range, max 6, clear error texts like the other fields); `editCells` takes `charts`; the `edit_cells` tool schema/description updated (arguments `{app_id, sheet?, cells?, charts?}`, one required); `show_app` sheet format text mentions `charts` in one short line. Stay inside `tests/prompt-size.spec.ts` (`plain: 4700`; trim wording elsewhere, never raise it).
- [ ] Tests (validation, edit_cells with charts, listing/version count), `docs/changes/2026-12-15-sheets-charts.md`, CHANGELOG, OpenAPI. `pnpm typecheck`, full `vitest run --testTimeout=30000`. Commit.

## Web (`~/code/agentry-web`)

- [ ] `src/chat/sheet.ts`: `Chart` type and `charts` in `Sheet`, validated like the API (same limits and messages); `chartData(workbookSheet, values, chart)` pure helper that turns a range plus computed values into `{labels, series}`; unit tests.
- [ ] `src/chat/sheet-import.ts` + the Import menu in `CanvasView` (sheet kind only), `SheetEditor` accepting a replacement workbook (`controlRef` method or prop) that goes through autosave as a user edit; tests with a small generated xlsx and csv (limits, formulas, errors).
- [ ] Charts view: `src/ui/preview/SheetCharts.tsx` (dynamic-imported Recharts), the Sheet | Charts switch, Add chart dialog, remove; computed values read through `SheetControl`; refreshes when cells or charts change. Visual check at 1500x900 and ~540px panel, light and dark.
- [ ] Artifacts thumbnail ignores charts; chat card unchanged. CHANGELOG, AGENTS.md licence line for Recharts. `pnpm typecheck`, `pnpm test`. Commit.

## Check afterwards (me, in a browser)

Import a small xlsx with a formula and a CSV; ask the chat for a "monthly budget with a bar chart of spending by category" (cells and chart in one call); open Charts, add a line chart by hand, remove one; reload (charts persist); dark mode; narrow panel.
