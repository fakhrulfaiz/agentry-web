# Workflows: watching a run

Status: approved in chat 2026-12-26 (items 1 to 4, then 5 and 6).

## Why

Making a workflow works well. Watching one run did not: every step looked the same, a small dot changed, and the answer to "what is it doing, what does it want from me" was in the panel only.

## Checked in DSH first

DSH's `packages/workflow` is a tool with which a model writes a script of agent calls. It has no canvas and no picture of a run. Ours stays, on the vendored xyflow canvas and the picture of `BranchPicture`.

## What changes

1. **The canvas shows the run**, while one goes on or the Runs panel is open. While you only edit, steps look as before, with their small mark.
   - A running step has a coloured edge and its time counts. A finished one has a check and its time, a failed one a red edge.
   - A line the work passed gets the accent colour; the one it is passing moves. Ways not taken, and steps not reached when the run is over, are faint.
2. **A step that needs you has Approve and Decline on it**, or Answer in chat when its agent asks.
3. **Runs panel: one line per step** (mark, name, time). It opens for the output; a failed step and one that needs you are open from the start.
4. **Picture and canvas go together**: a bar in the picture moves the canvas to its step and opens its line.

5. **A coloured tile per type of step**, by family: what starts it (violet), AI (blue), apps and the web (teal), the way it goes and waiting (orange), asking you (pink), plain data (grey). `NODE_HUE` in `node-look.ts`; the same tile is in the step's dialog.
6. **On a phone the steps are a list** from top to bottom, with Canvas one tap away (remembered). Steps that can run at the same time stand beside a rail; a step says what it follows when that is not simply the ones above. The list follows the run and stops at the step that needs you; the result stays until the steps are edited. The toolbar is two short rows (Redo and Tidy layout are under More). Order: `src/workflows/step-list.ts` (pure); `WorkflowSteps.tsx` draws it with the same `StepFace` as the canvas.

The rules are in `src/workflows/canvas-run.ts` (pure). The editor itself (dragging, settings, Add step) does not change.

## Motion

Colours and faintness cross-fade; the running edge pulses softly. Still under reduced motion.
