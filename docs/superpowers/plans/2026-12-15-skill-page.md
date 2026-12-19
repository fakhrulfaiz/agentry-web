# Skill page (file-system view) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A skill opens as its own page (`/plugins/skills/[name]`) with Overview and Files tabs, a folder tree, a file preview and a zip download, replacing the side panel.

**Architecture:** Web only, no API change. The page reads `api.viewSkill(name)` (files, `SKILL.md`, kind) and, for an installed skill, `api.getSkill(id)` (source, used by). The Files tab reuses `FileTree` + `buildTree`; the preview reuses `Markdown`, `CodeBlock` and `languageOf`. The zip is built in the browser from the files read through `api.readSkillFile`.

**Tech Stack:** Next.js App Router, astryx, StyleX (layout glue only), Vitest + Testing Library, `fflate` (MIT, new, exact version).

**Spec:** `docs/superpowers/specs/2026-12-15-skill-page-design.md`

## Global Constraints

- Astryx components and tokens; StyleX for layout glue only; no raw hex/px, no `className`/`style`, no raw `<div>`.
- No explanatory copy in the UI: only labels, errors and warnings. No Anthropic name, logo or branding.
- Exact dependency version for `fflate` (no `^`/`~`); check its licence is MIT first.
- No API or BFF allow-list change (`GET /agents/skills/view/{name}`, its files route and `GET /agents/skills/{id}` already exist).
- Browser JavaScript never contains an Agentry credential (all reads go through the existing BFF client).
- Read-only: no edit, add, rename or delete of files, no version picker, no project/sandbox skills (this step).
- Update `CHANGELOG.md` with a dated bullet. Never add `Co-Authored-By` or any AI attribution to commits. Commit as `fakhrulfaiz <fakhrulfaiz2003@gmail.com>`; commit only your own files by path.
- Pages that need request data render dynamically (`export const dynamic = 'force-dynamic'`).

## Review Focus

1. A skill name with characters that need encoding (spaces, `:`): the page URL, the API calls and the back link must all work.
2. A skill with no installed row (built-in): Overview shows kind only, no empty "Source" or "Used by" rows, no crash.
3. A file that fails to read or is not text: an inline warning in the preview, the tree still works, the zip leaves it out and still downloads.
4. A skill with one file, or `?file=` naming a path that does not exist: falls back to `SKILL.md`.
5. A skill that does not exist or the API is down: an inline notice with a way back, never a blank page.

---

### Task 1: Pure helpers and the zip

**Files:**
- Create: `src/skills/skill-files.ts`
- Modify: `package.json`, `pnpm-lock.yaml` (add `fflate`)
- Test: `tests/unit/skill-files.spec.ts`

**Interfaces:**
- Produces:
  - `skillTree(files: { path: string; bytes: number }[]): TreeNode[]` (nests by `/`, folders first, nothing hidden: pass `keep = () => true` to `buildTree`, `size` = `bytes`).
  - `isMarkdownFile(path: string): boolean` (`.md`, `.markdown`, case-insensitive).
  - `stripFrontmatter(text: string): string` (the `bodyOf` of the old `SkillDetail`, moved here).
  - `resolveFile(files: { path: string }[], wanted: string | null): string` (returns `wanted` if listed, else `'SKILL.md'` if listed, else the first path, else `'SKILL.md'`).
  - `buildSkillZip(name: string, files: { path: string; content: string }[]): Uint8Array` (entries under the folder `name/`, text encoded as UTF-8, via `fflate`'s `zipSync`).
  - `skillZipName(name: string): string` (`<name>.zip` with characters outside `[A-Za-z0-9._-]` replaced by `-`).

- [ ] **Step 1: Check the licence and add the dependency.** Run `pnpm view fflate license version`; expect `MIT`. `pnpm add -E fflate@<that version>`. Note the version in the commit message.
- [ ] **Step 2: Write the failing tests** in `tests/unit/skill-files.spec.ts`: `skillTree` nests `scripts/run.sh` under a `scripts` dir with `size` 12 and lists the dir before `SKILL.md`; `resolveFile(files, 'nope/x.md')` is `'SKILL.md'`, `resolveFile([{path:'a.md'}], null)` is `'a.md'`; `isMarkdownFile('README.MD')` is true, `'run.sh'` false; `stripFrontmatter('---\nname: x\n---\nbody')` is `'body'`; `buildSkillZip('my skill', [{path:'SKILL.md',content:'hi'},{path:'scripts/a.py',content:'é'}])` unzipped with `unzipSync` has keys `my skill/SKILL.md` and `my skill/scripts/a.py` and `strFromU8` of the second is `'é'`; `skillZipName('my skill:v2')` is `'my-skill-v2.zip'`.
- [ ] **Step 3: Run** `pnpm exec vitest run skill-files`; expect FAIL (module missing).
- [ ] **Step 4: Implement** the six exports in `src/skills/skill-files.ts` (pure, client-safe, no `server-only`).
- [ ] **Step 5: Run** the same command; expect PASS.
- [ ] **Step 6: Commit** `package.json pnpm-lock.yaml src/skills/skill-files.ts tests/unit/skill-files.spec.ts` as `feat: skill file helpers and zip`.

### Task 2: The page, its tabs and the Overview

**Files:**
- Create: `app/(app)/plugins/skills/[name]/page.tsx`, `src/ui/plugins/SkillPage.tsx`, `src/ui/plugins/SkillOverview.tsx`
- Test: `tests/component/skill-page.spec.tsx`

**Interfaces:**
- Consumes: `skillVisual`, `formatSize` (from `SkillDialogs`), `IconTile`, `Markdown`, `api.viewSkill`, `api.getSkill`, `useSectionHref` (the `href` helper `SkillsTab` uses), `stripFrontmatter`.
- Produces:
  - `SkillPage({ name }: { name: string })` (client): loads the view, then the manifest when `view.id` is set; header (back link "Plugins" to `href('/plugins?tab=skills')`, `IconTile`, `/name`, kind `Token`, Download button wired in Task 3); two tabs **Overview** and **Files · N**; the tab is the `tab` query value (`overview` default, `files`).
  - `SkillOverview({ view, manifest }: { view: SkillView; manifest: SkillManifest | null })`: left: the description and `SKILL.md` body rendered (`Markdown`); right column of `DefinitionRow`s (`src/ui/shared/DefinitionRow.tsx`): Kind, Source (GitHub: link to `https://github.com/<repo>/tree/<ref>/<path>`; upload / editor / chat as words), Used by (count), Status, Updated, Scripts (Yes). Rows with no value are left out.
  - The server page passes `name` from `params` (decoded once) and sets `export const dynamic = 'force-dynamic'`.

- [ ] **Step 1: Write the failing tests** in `tests/component/skill-page.spec.tsx` (mock `@/api/client` like `skills-tab.spec.tsx`, mock `next/navigation` with `useSearchParams`/`useRouter`): a library skill (`kind:'library'`, `id:'sk1'`, manifest with `source:'github'`, `origin.repo:'acme/skills'`, `used_by:['agent_1']`) shows kind "Library", a link whose `href` contains `github.com/acme/skills`, and "Used by"; a built-in view (no `id`) shows "Built-in" and no "Source" or "Used by" text and never calls `getSkill`; `viewSkill` rejecting shows an inline notice and a "Plugins" link; the **Files · 2** tab label shows the file count; name `my skill:v2` is passed to `viewSkill` decoded.
- [ ] **Step 2: Run** `pnpm exec vitest run skill-page`; expect FAIL.
- [ ] **Step 3: Implement** the three files. The page route is a thin server component; `SkillPage` owns the fetching with the same `alive` cancel pattern as the old `SkillDetail`; skeleton while loading.
- [ ] **Step 4: Run** the same command; expect PASS. Run `pnpm typecheck`.
- [ ] **Step 5: Commit** the new files as `feat: skill page with an Overview tab`.

### Task 3: The Files tab and the download

**Files:**
- Create: `src/ui/plugins/SkillFiles.tsx`
- Modify: `src/ui/plugins/SkillPage.tsx` (render it for `tab=files`; Download button)
- Test: `tests/component/skill-files.spec.tsx`

**Interfaces:**
- Consumes: `skillTree`, `resolveFile`, `isMarkdownFile`, `stripFrontmatter`, `buildSkillZip`, `skillZipName`, `FileTree`, `CodeBlock`, `Markdown`, `languageOf`, `api.readSkillFile`.
- Produces: `SkillFiles({ name, view, file, onFile }: { name: string; view: SkillView; file: string; onFile(path: string): void })` and `downloadSkill(name: string, files: { path: string }[]): Promise<{ skipped: string[] }>` (reads every file with `api.readSkillFile`, leaves out those that fail, builds the zip, triggers a browser download of `skillZipName(name)`).

- [ ] **Step 1: Write the failing tests** (jsdom, `readSkillFile` mocked): opening the tab shows `SKILL.md` rendered (the frontmatter is not shown) with a path line `/SKILL.md`; the code toggle (an icon pair, labels "Preview" and "Code") switches to highlighted source; clicking `scripts/run.sh` in the tree calls `onFile('scripts/run.sh')` and, when `file` is that path, shows its content in a `CodeBlock`; a `readSkillFile` rejection shows a warning `Banner` in the preview while the tree stays usable; `file="missing.md"` is resolved to `SKILL.md` by the page; with a narrow viewport (`matchMedia` mocked for `SECTION_NAV_QUERY`-style query) the tree is replaced by a `Select` of paths; `downloadSkill` with one failing file resolves `{ skipped: ['bad.bin'] }` and a banner names the skipped file after the Download button is pressed.
- [ ] **Step 2: Run** `pnpm exec vitest run skill-files`; expect FAIL.
- [ ] **Step 3: Implement** `SkillFiles` as a bordered two-column layout (tree about 16rem, preview fills) using `FileTree` with `expandTop`, `renderEnd` showing `formatSize`; one file is read at a time and cached by path; the Download button in the header calls `downloadSkill` and shows a `Banner` when some files were skipped.
- [ ] **Step 4: Run** the tests and `pnpm typecheck`; expect PASS.
- [ ] **Step 5: Commit** as `feat: skill Files tab with preview and zip download`.

### Task 4: Switch the entry points, remove the drawer, finish

**Files:**
- Modify: `src/ui/plugins/SkillsTab.tsx` (two `href`s at the `?skill=` links become `href('/plugins/skills/' + encodeURIComponent(name))`; drop the `opened` / `SkillDetail` use), `tests/component/skills-tab.spec.tsx` (drawer assertions become link-target assertions), `CHANGELOG.md`, `AGENTS.md` (Status line: skills open as a page)
- Delete: `src/ui/plugins/SkillDetail.tsx`
- Test: `tests/component/skills-tab.spec.tsx`

- [ ] **Step 1: Update `skills-tab.spec.tsx` first** so a card's link `href` is `/plugins/skills/<encoded name>` and nothing mentions the drawer; run `pnpm exec vitest run skills-tab`; expect FAIL.
- [ ] **Step 2: Change `SkillsTab.tsx`** (both links; remove `opened`, the `SkillDetail` import and render; keep `useSearchParams` only if still used elsewhere in the file), delete `SkillDetail.tsx` and keep `formatSize`/`languageOf` where they are (they are used by the new files).
- [ ] **Step 3: Run** `pnpm typecheck && pnpm test`; expect all pass (re-run a single timing-out file alone before treating it as a failure).
- [ ] **Step 4: Live check in the browser** (herdr `agentry-web` runs dev; one login, Playwright at 1500x900, 429 on repeated logins): open a built-in skill (Overview, then Files, switch to a script), a library skill and an imported one; Download the zip and list its entries; a bad name shows the notice. Look at screenshots of Overview and Files before reporting. Do not create or delete user data.
- [ ] **Step 5: Add the CHANGELOG bullet** (dated 2026-12-15) and the AGENTS.md status line; commit all of Task 4's files as `feat: skills open as a page; the side panel is removed`.
