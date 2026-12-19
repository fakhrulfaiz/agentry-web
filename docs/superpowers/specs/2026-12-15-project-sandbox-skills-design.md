# Project skills and sandbox skills

Date: 2026-12-15. Status: design, awaiting approval. Builds on `2026-12-15-skill-page-design.md` (the skill page).

## Intent

A project or a sandbox can carry its own know-how, so a team or a task does not have to put everything in the owner's library.
Today a chat sees built-in skills, the owner's library skills and skills private to its agent. A project is only a group of
chats and a sandbox only receives a read-only copy of the library, so neither can have a skill of its own.

## Two pieces (the user chose "project sandbox first"; the where-it-lives choice is my recommendation)

### Piece 1: project skills (saved in Agentry)

- A skill attached to a project (new scope `project`, with a `project_id`, next to `library` and `agent`). Created the same ways
  as other skills (write one, upload a zip, import from GitHub), from a **Skills** section on the project.
- Every chat in the project gets its project skills, whatever agent it uses, in addition to the agent's own selection.
- Shown on the Plugins Skills tab and the skill page with a **Project: <name>** label; Used by shows the project.
- Archiving or deleting the project does not delete the skill silently: it moves to the owner's library on delete (decision for
  the builder to confirm in the plan; default: archived with the project, restorable).

### Piece 2: sandbox skills (real files in the workspace)

- A folder `.agents/skills/<name>/SKILL.md` (and its files) inside a sandbox's workspace is a sandbox skill. It travels with the
  sandbox's snapshots and files-only downloads, and the agent can write it with its normal file tools.
- The environment detail page lists them (a **Skills** section) and each opens on the skill page (Files tab, read-only, the
  same page as every other skill, labelled **Sandbox: <name>**), read through the environment file routes that already exist.
- The agent uses them: in a chat that runs in that sandbox, its sandbox skills are added to the catalog (the `/` picker and the
  model's skill list). **Open technical question:** the API's skill catalog reads the server's folders, and a sandbox's workspace
  lives inside the container, so the API must list and read `.agents/skills` through the sandbox file API at session start.
  Task one of this piece is a spike that proves it, and the plan stops and asks if it does not work.

## Goals / non-goals

- Goals: one skill page for all five kinds (built-in, library, agent, project, sandbox); labels say where a skill lives; the
  agent really uses project and sandbox skills.
- Non-goals now: editing files of project or sandbox skills (this is step 2 of the skill page, covered there); sharing skills
  between people (no end-user ids); a per-chat skill picker.
- Anti-goals: a project skill leaking into other projects; a sandbox skill running anything on the server (the sandbox copy is
  read as text; scripts only run inside the sandbox as today).

## Approaches considered

1. Everything saved in Agentry (simple, works without a sandbox, but sandbox skills would not travel with snapshots and the agent
   could not create them with file tools). 2. Everything as workspace files (matches Claude Code, but a project has no workspace
   of its own, so projects would need one). **3. Chosen: projects saved in Agentry, sandboxes as workspace files**, each where it
   fits what the thing is.

## Constraints

Agents and bots stay loosely coupled (generic code, no bot imports). Skill scopes change in the API (migration, `SkillScope`,
`resolveAgentSkills` taking the session's project, routes with the owner check), then the web. The prompt-size budget test must
still pass (no new tool is added; project and sandbox skills use the existing skill listing). No explanatory UI copy. Updates to
`CHANGELOG.md` in both repos.

## Left to the builder

Names of routes, the migration, the exact labels, how archive/delete treat project skills (default above), and the result of
the sandbox spike.
