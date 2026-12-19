# Vendored from xyflow (React Flow)

- Source: https://github.com/xyflow/xyflow, commit `1bc405cd113618c17fd181b931a9fe573bec9fee`
  (`@xyflow/react` 12.12.1, `@xyflow/system` 0.0.84), copied 2026-12-14.
- Licence: MIT, `LICENSE.xyflow.txt`.
- Copied: `packages/system/src` to `system/`, `packages/react/src` to `react/`.

Local changes:

- Upstream stylesheets replaced by `canvas.css` (their structural rules, our theme's colours);
  `styles/utils.ts` moved to `react/utils/styles.ts`.
- `@xyflow/system` imports point at `system/`; `classcat` replaced by `react/utils/classcat.ts`.
- Ref types adjusted for React 19.
