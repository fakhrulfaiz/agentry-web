# Activity under the Screen view

Status: approved (2026-12-21, in chat).

## Intent

The Screen view shows this computer's screen at the top with empty room below. The room shows what the bot is doing on
the screen, so the person can follow along and see where it got stuck.

## What the person sees

"Activity", newest first: one line per screen step with a running, done or failed mark and how long ago. Nothing below
the screen when there are no steps.

- A line is the step's `description`, which the model writes for every `cua_run_code` call. A tool without one (the
  Linux cua-driver tools) shows its name. The program code and the text being typed are never sent beyond what the
  description itself says.
- The last 50 steps, held in the API's memory, gone on restart.
- Steps of Agentry's own loop and of an agent brain (Claude Code) both show. A step refused by the switch, Stop or the
  person is not listed: nothing happened on the screen.

## Parts

- API: `ScreenActivity` (`src/screen/computer-use.ts`) keeps the list; the gate (`installComputerUseGate`) and the brain
  relay (`src/screen/brain-screen.ts`) add to it; `GET /agents/screen` returns it as `activity`
  (`{ id, label, status: 'running' | 'done' | 'failed', at }`, `at` in milliseconds).
- Web: `ScreenView` reads `GET /agents/screen` about once a second while visible and lists it under the picture. An
  older API without `activity` shows no list.

## Approaches

1. Activity list (picked). 2. Allowed apps with Remove (already in the agent's settings). 3. Both.

## Checked in DSH first

DSH's `ui-cua` renders each `cua` call as a row inside its own conversation UI from that chat's items; the host keeps no
log of screen steps across chats, and `cua/operation-submit` carries no readable description. Agentry records the call's
own `description` at the two places it already gates these calls.
