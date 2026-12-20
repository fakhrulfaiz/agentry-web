# Local edition Stage 2b: workspace folder and connections (2026-12-19)

Web `develop`: 24f0025 (workspace folder), 4976a0f (connections). API `feat/local-edition-stage1`: 204e373, 71cbf8c (`GET /v1/agents/server`). Nothing pushed.

## Done
- Workspace folder: second welcome step (native dialog in the main process, IPC only through the sandboxed preload), default `<Documents>/Agentry`, tray item, `workspaceRoot` in settings.json, passed as `AGENTRY_WORKSPACES`; pure win32/posix path rules refuse the data folder, its parents and children (also through symlinks).
- Connections (Task 7 plus all OpenMausBot additions): see `docs/desktop.md` "Servers".
- Per-launch capability: children read one stdin line (guard.mjs); every request to the local web/API port needs `x-agentry-launch`. Checked against the real DSH API and web (old packaged copies) under xvfb: bare request 403, with token 200, token absent from `/proc/<pid>/environ`.

## Not verified
- Windows and macOS (paths are only tested with `path.win32` semantics); a real window click-through of the welcome step, tray radio list, switcher page, and an actual switch to a hosted server (only unit tests with fake servers); the API route in a running API (unit/integration tests only); the packaged AppImage was not rebuilt, so the opt-in smoke test (updated for the token) was not run.
- Electron on a Linux box without xdg user dirs returns the home folder for `documents`, so the default there is `~/Agentry`.

## Open
- The `data/local-key` file is readable by any same-user process; the capability stops port access only.
- Server id is stored in a file (beside the SQLite file, `uploads.dir`, or the DSH home), not the database; a Docker deployment without a volume there gets a new id after each recreate (set `AGENTRY_SERVER_ID`).
- A hosted key reaches the web server only in the sign-in request body (sealed session cookie), not on stdin.
- Existing chat folders are not moved when the workspace folder changes.
