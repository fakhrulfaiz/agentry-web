# Skill page (file-system view)

Date: 2026-12-15. Status: design, awaiting approval.

## Intent

A skill opens as its own page, like Claude's plugin page, not in a 720px side panel. The person can browse a skill as a small
codebase (folder tree, any file previewed), read where it comes from and who uses it, and download it. Editing the skills a
person made is a second step on top of this page.

## Goals

- Route `/plugins/skills/[name]` (kept under the Plugins page; "Plugins" back link), tabs **Overview** and **Files · N**.
- **Overview**: description; the skill and its file link; right column: kind (Built-in / Library / This agent only), source
  (GitHub repo link, upload, editor, chat), used by (agents), status, updated, has scripts.
- **Files**: folder tree on the left (reuse `src/ui/preview/FileTree.tsx` + `src/preview/tree.ts`), preview on the right:
  `SKILL.md` and other Markdown with a rendered / code toggle, everything else as highlighted code with line numbers; a path
  line above the preview; the selected file is in the URL (`?file=path`) so it can be linked.
- **Download** the skill as a `.zip`, built in the browser from the files the viewer already reads.
- Every place that opened the side panel (`SkillDetail`) links to the page; the drawer is removed.

## Non-goals (this step)

- No editing, adding, renaming or deleting files (step 2: only skills the person made, source `editor` or `chat`).
- No version picker (only agent-learned skills keep a history; it comes with step 2).
- No project or sandbox skills (a separate design; they reuse this page with a label).
- No API change.

## Anti-goals

- Not a second file browser: the tree is the shared one. No explanatory copy. No Anthropic branding.

## Approaches considered

- A: page only, editing never. B: page and editing together (needs new API file routes and a history). **C (chosen by the user): page
  now, editing as step 2**, so the new look ships early and the editing API gets its own review.

## Decisions (mine, to check)

- Zip is made in the browser with `fflate` (MIT; to be licence-checked and pinned to an exact version). Files the viewer cannot
  read as text are left out of the zip and the file preview says why.
- Data: `api.viewSkill(name)` (files, `SKILL.md`, kind) and, for an installed skill, `api.getSkill(id)` for source and
  `used_by`; built-ins have no source row, so Overview shows kind only.
- Large files: preview what the file route returns; a failed file shows an inline warning, never a blank pane.
- Narrow screens: the tree becomes a select above the preview.
- Visual: astryx components and tokens, StyleX for layout glue only; a quiet, bordered tree and preview in the existing theme.

## Tests

Unit: zip builder and tree from `view.files`. Component: Overview facts, file switch updates `?file`, markdown toggle, a failing
file shows the warning. One live check in the browser on a built-in, a library and an imported skill.
