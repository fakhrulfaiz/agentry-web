# Undo for files

One button on the "3 files changed" card puts the files back as they were before that answer. For every kind of file, in
a chat's folder on the server, in a folder on This computer, and in a sandbox; also in folders that are no git project.

## Checked in DSH first

`workspace-changes` (loaded by `dsh-web-app`) copies the working tree before and after each turn and shows what changed.
It cannot put anything back, gives no access to its copies, sees only file tools in folders without git (so nothing of
Claude Code there), and forgets all when its session closes. Our `src/history/sandbox-changes.ts` does the same inside a
sandbox, with a hidden git repository beside the workspace. That one is the base: it learns to work on the host too, and
to put files back. DSH's stays as the fallback where ours cannot run.

## Approaches

1. **Our hidden repository, on the host as in the sandbox (chosen).** One recorder, exact bytes, any folder.
2. Apply DSH's differences backwards. Text only, no documents or sheets, not in a folder without git.
3. Copy the folder with our own code, without git. Works without git, but is a second way beside the sandbox's.

## Rules

- **What is put back:** exactly the files that this answer changed. A new file goes away, a deleted one comes back, a
  changed one gets its old bytes. Nothing else is touched, and never the project's own `.git`.
- **Changed again later:** a file that is not as the answer left it is not touched. The person sees its name and may say
  "Put back anyway". All or nothing: without that word no file changes.
- **And back again:** after Undo the card offers Redo, by the same rules, from a copy made just before the Undo.
- **Never while the chat works** (409).
- **The agent hears it** with the person's next message, in one line with the file names.
- **Kept** 14 days and while the chat exists, also when the API restarts (host). In a sandbox: as long as the sandbox's
  `/tmp`, as today.
- **Too big** (over 20,000 files or 500 MB, or a home or root folder): no copy, no button; the card from DSH stays.
- Files that `.gitignore` leaves out, `node_modules` and the like are not copied. A git project inside the folder
  counts as one thing and is not looked into.

## API

- `GET …/turns/{turn_id}/changes` gets `undo`: `"ready"`, `"undone"` or `null` (cannot be undone).
- `POST …/turns/{turn_id}/changes/undo` and `…/redo`, body `{ force?: boolean }`: the new state of the card.
  409 `turn_running`; 409 `files_changed` with `files`; 404 when the copies are gone.

## Safe on the host

The copies hold what is in people's folders: they lie in `<DSH home>/agentry/undo`, which no agent on this computer can read.
Git runs with no configuration but ours (no hooks, filters, line-end changes), never through a shell with a file's name
in it, and never writes through a link that leads out of the folder.
