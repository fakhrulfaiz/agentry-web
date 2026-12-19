# Sheets canvas (2026-12-15)

User's decision (2026-12-15): in claude.ai, **Sheets is Excel** (a real spreadsheet you click into); **Data** is something else: talking to your data and building dashboards (like Wren AI). This plan is Sheets only. The Data tile stays "Coming soon" until its own design. Same shape as the Docs canvas (`2026-12-15-docs-canvas.md`): click Sheets, a real blank spreadsheet opens beside a chat with no model turn; you type in cells, the agent fills and changes it through tools.

## Decisions (made by Claude)

- A sheet is an **app of kind `sheet`** in the same store (log lines, `app_edits`, apps listing, `read_app`, versions). Its `html` field holds a **JSON workbook** (our own small format, not Univer's snapshot, so the model can write it and we can convert):
  `{"sheets":[{"name":"Sheet1","cells":{"A1":"Item","B1":"Price","A2":"Tea","B2":3.5,"B3":"=SUM(B2:B2)"},"colWidths":{"A":160},"frozenRows":1}]}`
  Cell values: string, number, boolean; a string starting with `=` is a formula; empty cells are absent. Cell refs are A1 style. Optional per-cell style is out of v1 except bold header via `"bold":["A1:B1"]` (list of ranges). Max 5 sheets, 2000 rows x 52 columns, 256 KB.
- Editor: **Univer** (Apache-2.0 core only; **no `@univerjs-pro/*` packages**): use the open presets (`@univerjs/presets` with `preset-sheets-core`, formula engine included). Loaded only on the canvas with a dynamic client-only import (it is large; it must not load on other pages). Convert our JSON <-> Univer workbook data in `src/chat/sheet.ts` (pure functions, unit tested). Univer calculates formulas itself in the browser; the JSON keeps the formula text, never the computed value.
- The agent writes sheets with `show_app` (`kind: "sheet"`, `html` = the JSON, invalid JSON is a tool error the model reads) and changes cells with a new tool **`edit_cells`** (`app_id`, `sheet?` (default first), `cells`: object of A1 ref -> value, `null` clears). Result `{ app_id, title, kind, html }` (whole new JSON) like `edit_app`, counted as a version. `edit_app` (find/replace) also works on the JSON text but the prompt tells the model to prefer `edit_cells`. Note for the model: it sees formulas, not computed numbers.
- The Sheets tile creates a chat with no model turn (`createSession({text:'', title:'Untitled spreadsheet'})`), then a blank sheet app (one sheet, empty cells: `{"sheets":[{"name":"Sheet1","cells":{}}]}`), then opens `/c/<session>?app=<app_id>`. The per-turn note about hand-made apps already covers the model knowing it exists (check its wording says "item", not only "document").
- While the agent writes (`live`), the grid is read-only and shows "Building…" until the JSON is complete (partial JSON is not rendered). Autosave 1.5 s after a real change through the existing PUT, comparing the converted JSON against the loaded baseline so mounting never saves (same rule as DocEditor).
- Export v1: **Download as Excel (.xlsx)** with `exceljs` (MIT; formulas kept as formulas) and **CSV** (first sheet, computed values). Import of an `.xlsx` is not v1. **Publish is not offered for sheets in v1** (hidden; the API answers 400 `kind_not_publishable` for a sheet).
- Artifacts page: kind `sheet` is listed under Sheets (the chip exists); thumbnail is a small static table of the first rows (no Univer on the list page). Tiles: Docs, Slides, Website, **Sheets** (new, real), Data (Coming soon, new icon/label stays "Data").
- Out of scope: charts (a later step with a free chart library), pivot tables, import, cell styling beyond bold headers, multi-user editing.

## API (`~/code/dsh-agents-api`)

- [ ] `SHOW_APP_KINDS` gets `sheet` (types, OpenAPI enums, migration `0034` widening the `app_edits.kind` check like `0033`). `show_app`, `POST .../apps` and `PUT` validate a sheet's `html` as the JSON workbook (limits above) with a clear error; `show_app` description: sheet is a spreadsheet, JSON format in two lines (budget: `tests/prompt-size.spec.ts` plain 4700, trim wording elsewhere, never raise the budget).
- [ ] `edit_cells` tool beside `edit_app` (same unread-edit guard and version counting, `tool-groups`), errors the model can read (unknown sheet, bad ref, bad value type, result over limits).
- [ ] Publish a sheet answers 400 `kind_not_publishable`. The hand-made-app note wording works for any kind.
- [ ] Tests (validation, tool, listing/version, note), `docs/changes/2026-12-15-sheets-canvas.md`, CHANGELOG, OpenAPI. `pnpm typecheck`, full `vitest run --testTimeout=30000`. Commit.

## Web (`~/code/agentry-web`)

- [ ] Add Univer open packages and `exceljs` with `pnpm add --save-exact`; check each licence (Apache-2.0 / MIT) and that none is `@univerjs-pro/*`; AGENTS.md note. Make sure Next bundles them (client-only dynamic import, any needed `transpilePackages`/CSS import) without breaking `pnpm typecheck` / tests (mock Univer in jsdom tests).
- [ ] `src/chat/sheet.ts`: types, `parseWorkbook(json)`, `blankWorkbook()`, `toUniver(workbook)` / `fromUniver(data)`, `workbookToCsv(workbook, values?)`, thumbnail rows helper; unit tests incl. formulas, bold, limits, round trip. `AppKind` gets `sheet`; `edit_cells` completed calls count as versions (like `edit_app`).
- [ ] `src/ui/preview/SheetEditor.tsx` (client-only, dynamic): Univer in the canvas with autosave and Saved/Saving/Unsaved/Not saved mark, read-only while live ("Building…"), conflict handling as DocEditor. `CanvasView` renders it for kind `sheet`: Preview/Code, device widths, Present, Edit, Publish hidden; Download menu: Excel (.xlsx) and CSV; version arrows, Refresh stay. Header one row at ~540px.
- [ ] Sheets tile on Artifacts (same flow as the Docs tile, title "Untitled spreadsheet"); Data tile stays Coming soon with the table-chart icon swapped for a dashboard-style icon; chat card label "Spreadsheet"; filter chip and thumbnails for `sheet`.
- [ ] Tests: workbook conversion, editor loads and saves a real change and never saves on mount, read-only while live, tile flow, CSV and xlsx export (xlsx: formulas kept). CHANGELOG. `pnpm typecheck`, `pnpm test`. Commit.

## Check afterwards (me, in a browser)

Click Sheets, type values and a formula, reload (persists, formula still calculates); ask the chat to build a small budget table with totals (formulas); ask to change a few cells (`edit_cells`); download .xlsx and open it with a library to confirm formulas; confirm Univer loads only on the sheet canvas.
