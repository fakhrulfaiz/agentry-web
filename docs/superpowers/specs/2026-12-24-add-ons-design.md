# Add-ons: tools and workflow nodes from another program

Approved 2026-12-24 (part 3 of "One Agentry, and add-ons"). Covers the API, the web app, the desktop app, Tracepage and Agent dock.

## Goal

An add-on is a program of its own (Tracepage first) that gives Agentry chat tools and workflow nodes. Agentry knows no
add-on by name: the add-on describes itself, and Agentry draws the page, the form and the node from that.

## Checked in DSH first

DSH plugins run inside the host and need a restart and a trusted package; they bring tools and skills, not workflow nodes
(workflows are Agentry's own). Tracepage's DSH plugin stays for other harnesses. An add-on uses DSH's MCP client for its
chat tools, through Agentry's MCP server registry, so nothing is mounted a second way.

## The contract (version 1)

The add-on serves, with `Authorization: Bearer <key>`:

- `GET <address>/api/addon`: `{ contract: 1, id, name, version, description, open, servers: [{ label, title, path }], nodes: [Node] }`.
  What it lists is what the key may use, so choices (apps, collections, agents) are in the fields already.
- `POST <address>/api/addon/nodes/<name>`: `{ fields, request_id }`, answers `{ status: "done", output, way? }`,
  `{ status: "working", job }` or `{ status: "failed", error }`. The same `request_id` never does the work twice.
- `GET <address>/api/addon/jobs/<job>?wait=20`: the same answer again.

`Node`: `{ name, title, description, icon?, fields: [Field], outputs: [{ name, type, description? }], ways?: [{ name, title }] }`.
`Field`: `{ name, label, type: text | long_text | number | yes_no | choice | file, required?, default?, choices?: [{ value, label }], placeholder?, help? }`.
A `file` value arrives as `{ name, media_type, data }` (base64).

## In Agentry

- `addons` collection (Postgres and SQLite): address, key (stored like an MCP server's header, masked in answers, never in the
  browser), on/off, last manifest. Switching on adds its chat servers to the MCP server registry; switching off takes them away.
- Workflow node kinds `addon` (`addon`, `node`, one `with.<field>` per field, `ways` copied from the manifest by the API) and
  `tool` (`server`, `tool`, `args`): any tool of a connected MCP server.
- Files: a file in a workflow is `{ file, name, media_type, bytes }`, where `file` is an uploaded file's id. A run can start with
  files, a webhook can receive one, and a step reads it by reference (`{{input.files.0}}`). Bytes are never in the run's data.
- A step that runs for each item and has ways out takes every way one of its items took.
- Requests to an add-on go only to the address the owner typed, without redirects.

## Not in this version (in the backlog)

Add-ons made by others (review and permissions), nodes from Agentry's sandbox service, files out of a node, files from
Telegram and e-mail into a workflow.
