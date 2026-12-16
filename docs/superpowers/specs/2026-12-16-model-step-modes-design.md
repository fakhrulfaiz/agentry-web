# Model step modes: Generate, Decide, Structured

Date: 2026-12-16. Status: draft for approval. Touches `agentry-web` (step panel, graph rules) and `dsh-agents-api` (runner, executor, graph checks).

## Intent and why

The model step (`llm`) is text in, text out. To route on a model's judgement today you wire it to a `switch` and hope its reply matches a case exactly; anything else falls to `else`. The user wants a router they can trust, picked from the normal model list (for example `typesafe/jev-1.13`), that may take more than one branch, and that can also return structured data. Attachments (images, PDFs) are wanted too but are a later stage.

## Goals

- One model step with a **Mode**: `Generate` (today), `Decide`, `Structured`.
- `Decide`: a fixed list of choices (name + one-line description); the model's reply is constrained to the list and validated; one or several choices can be taken (toggle); an `else` branch catches no match or an invalid reply.
- `Structured`: the user defines fields; the reply is validated JSON; later steps reference fields as `{{step.field}}`.
- The Model field is a selector over the model list (`api.models()`) that still accepts a typed id.
- Saved workflows keep running unchanged.

## Non-goals and anti-goals

- No separate `decide` / `extract` node kinds.
- The model never invents branches: choices are only what the user wrote. Open-ended labels are `Structured` with a string field.
- No silent failure: a reply that cannot be validated must end on `else` (Decide) or fail the step with a message (Structured), never pass through as if valid.
- Attachments (stage 2) are not in this stage. When added, a model that cannot take the kind of file fails the step with a clear message.

## Constraints

- A step records one `branch: string | null` (`runner.ts:469`); an edge is taken when `edge.branch === source.branch` (`runner.ts:598`). Edge checks live in `graph.ts` (`ways`, `switchCases`), duplicated in the web app's `src/workflows/graph.ts` (`ways`, `rewire`, `canConnect`).
- The model call can ask for `format: { type: 'json_schema', schema }` (`src/types.ts:171`). Whether each provider honours it is unverified; the executor must work without it (see below).
- Agents and bots stay loosely coupled; nothing here imports bot code.
- Update `CHANGELOG.md` in both repos with the behaviour change.

## Approaches considered

- **A. Mode on the existing `llm` node (chosen by the user).** One node, one model picker, one test-run path; runner change from one branch to a list.
- B. Separate `decide` and `extract` nodes. Simpler panels, but model, prompt, system prompt and later attachments copied three times, and new node kinds in both repos.
- C. Keep `llm` + `switch`, make `switch` multi-match. Smallest, but the model call stays unconstrained and it stays two nodes.

## Design (A)

**Fields on an `llm` node.** `mode` (`generate` default when absent), `choices` (list of `{ name, description }`), `multiple` (boolean), `schema` (list of `{ name, type, description }`, types string / number / boolean / list of strings), existing `prompt`, `system`, `model`, `provider`. A node without `mode` is `Generate`.

**Branches.**
- Step record gains `branches: string[] | null`; `branch` is kept for old rows and written for single-choice results. Readers treat a lone `branch` as a list of one.
- An edge is taken when `edge.branch` is in the step's branches. `ways()` for `llm` in `Decide` mode returns the choice names plus `else`; in other modes `[undefined]` as now. Choice names follow the `switch` rules: unique, not `else` or `error`, at most 20.
- Renaming or removing a choice rewires edges the way `rewire` does for switch cases.

**Executor (`runLlmStep`).**
- `Decide`: system text lists the choices with their descriptions and asks for the matching name(s) only; request a JSON schema with an enum (array when `multiple`). Parse and check every name is in the list and, when not `multiple`, that exactly one was given. Invalid: retry once with the error stated; still invalid: branches = `['else']`, output = the raw reply.
- `Structured`: request the schema, parse, check required fields and types, retry once; still invalid fails the step with the validation message. Output is the JSON text; data references read fields from it.
- Providers that do not honour `json_schema`: the prompt asks for JSON only and the same parse, check and retry applies.
- Output of a `Decide` step: the chosen names (one per line), so a following step can read them.
- Usage is recorded once per call, so a retry records two calls.

**Step panel (`StepSettings.tsx`).** A Mode selector at the top. `Generate`: as now. `Decide`: choices as rows (name, description), "Allow several" switch, a note-free layout. `Structured`: field rows. The Model field becomes a `Selector` over `api.models()` with typed-id entry. Handles on the canvas follow the choices.

**Test run (`test-run.ts`).** Already runs `llm`; show the chosen branches in the result.

## Stages

1. Decide + Structured modes, branches as a list, model selector (this design).
2. Attachments on the model step (images, PDFs first), with a per-model "accepts" flag. Own design.

## Left to the builder

Exact JSON shape of the stored `branches`, the migration for the step table, wording of the retry message, canvas handle layout for many choices, and the field-type picker's presentation.

## Open points (calls made, change if wrong)

- Retry once, then `else` (Decide) / fail (Structured).
- Choices are capped at 20, matching `switch`.
- `Decide` output is its input, passed through unchanged (decided 2026-12-16), so the steps after it get the original message; the chosen names are the step's branches.

## Example workflow (first one to build once the modes exist)

"Route an incoming message", using `typesafe/jev-1.13` as the decision model.

1. **Trigger** (webhook or message): the incoming text.
2. **Route** (model step, mode Decide, model `typesafe/jev-1.13`, several allowed): choices `billing` (money, invoices, refunds), `support` (something is broken), `sales` (pricing, plans, demos). Handles: billing, support, sales, else.
3. `billing` -> **Agent** step (billing agent). `support` -> **Agent** step (support agent). `sales` -> **Approval** then **Output**. `else` -> **Output** "needs a human".
4. A message that is both billing and support takes both branches.

## Changes found while planning (2026-12-16)

- Node `fields` hold only strings, numbers and booleans, so `choices` and the Structured field list are stored as text, one per line, like a switch's `cases`: `name: description` (choices) and `name: type: description` (fields, type `string` | `number` | `boolean` | `list`). The step panel reuses `PairRows`.
- A step's body is stored as JSON, so `branches` needs no SQL migration.
- Self-learning already asks a model for JSON in the prompt and reads it back tolerantly, so the executor does the same instead of relying on a provider `json_schema` option.
- `{{step.field}}` already reads fields of a step's JSON output; no change there.
