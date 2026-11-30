# Claude review prompt — bot chat workspace

Paste the block below into a fresh Claude session opened in `~/code/agentry-web`.
It asks for one read-only pass over every change in the bot chat workspace,
including the review fixes that landed after the first whole-branch review.

````text
You are a Senior Code Reviewer. Review the completed bot chat workspace in this
checkout read-only and report anything a person using this software would hit.

## What was built

A presentation-only redesign of the Bots area: a Chat | Bot switch on the right
of the open sidebar header (collapse button first, before the Agentry wordmark;
no mode switch in the collapsed rail), a bot/room sidebar roster, a compact
/bots launcher, room transcripts built from astryx chat components, bot settings
in a right-hand drawer, a simplified "Make a bot from <agent>" dialog, and a
shared roster that deduplicates loads and refreshes when a room is created or an
approval is answered. Queueing, @everyone, handoff, learning, presence,
approvals, the API contract and internal /bots routes are unchanged. The product
stays Agentry; no OpenMausBot code, assets, fonts, marks or colours were copied.

## Source of truth

- Binding spec: docs/superpowers/specs/2026-11-30-bot-chat-workspace-design.md
- Plan and test intent: docs/superpowers/plans/2026-11-30-bot-chat-workspace.md
- Changelog: CHANGELOG.md (2026-11-30 entries under Unreleased)

The spec is a vision document. Where it is silent, judge by what a reasonable
person would expect; silence is not permission. Explicit user corrections about
the sidebar header supersede earlier plan wording.

## Changes to check

Base: 927545a
Head: current HEAD at review time (`git rev-parse HEAD`); the roster fix is
`6f3e5c4` and the review-prompt doc was committed just after it.

Run from ~/code/agentry-web, prefixing shells with
`export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH`:

  git diff --stat 927545a..HEAD
  git diff 927545a..HEAD
  git log --oneline 927545a..HEAD

You may read any file in the checkout. Do not mutate the working tree, index,
HEAD, branch state, or remote. Do not push, merge, or publish.

## Review focus

- Needs-you outranks other room states, including busy and queued.
- A 401 anywhere in collectNeeds() sends the user to /login, never a stale roster.
- A reply streamed live and then stored appears once, including after a reload.
- Saving bot identity without touching presence omits presence from updateBot.
- Escape closes the settings drawer; the collapse button precedes the wordmark;
  Expand uses the same slot; the collapsed rail hides Chat | Bot.
- The launcher and sidebar share one roster load, and room creation or an
  approval answer refreshes every mounted roster view.
- Tests exercise real behavior: tests/component/bot-roster.spec.tsx,
  sidebar.spec.tsx, bots-page.spec.tsx, needs-you.spec.tsx, bot-room.spec.tsx,
  bot-contact.spec.tsx, evolution-dialog.spec.tsx and tests/unit/*.

## What to check

Plan alignment; code quality (separation, error handling, types, edge cases);
architecture (security, integration, performance); test coverage of real
behavior and regressions; production readiness (docs, obvious bugs, astryx
tokens and components rather than raw CSS/hex/px). Pay deliberate attention to
each review-focus item. Note that the first whole-branch review already found
and fixed three Important issues (roster refresh/dedupe and the component-level
duplicate-reply test); check the fixes themselves, not just the original code.

## Output

### Strengths
Specific, accurate praise.

### Issues
#### Critical (Must Fix)
#### Important (Should Fix)
#### Minor (Nice to Have)
For each: file:line, what is wrong, why it matters, how to fix. Say "None" for
empty sections.

### Declined to judge
List every behavior you considered and set aside as outside the plan/spec or
superseded, one line each with the reason. An empty list means you set nothing
aside. Nothing set aside may be dropped silently.

### Verification
Report the commands you ran and their results; do not claim tests pass without
fresh output.

### Assessment
Ready to merge? Yes | No | With fixes, plus a one- or two-sentence reason.

Be specific, calibrate severity honestly, and give a clear verdict.
````
