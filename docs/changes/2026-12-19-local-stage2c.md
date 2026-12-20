# Local edition Stage 2c (Windows-first follow-up), 2026-12-20

Commits on develop: file-URL `--import` fix; API host on a shipped node.exe on win32 (`nodeBinary`); `desktop-assemble.sh --target win32`, flatten script, node.exe checked against SHASUMS256; `.github/workflows/desktop.yml` (incomplete); Office runtime opt-in (`--with-office`) plus preview fallbacks; `quit-now` file for tests; docs.

Windows smoke (unpacked app, one temp folder, deleted afterwards): ready 21 s cold / 6 s warm; API on node.exe; 401/403/200 checks pass; Office route 503 render_unavailable; API tree kill recovered in 5 to 6 s; graceful quit 0.2 s, nothing left; sandbox (whoami, cmd, powershell) works under node.exe, write outside workspace denied. Idle RSS about 500 MB total.

Open: desktop.yml cannot pass on a clean runner (API, sandbox, DSH checkouts); NSIS installer never run; stdin does not reach a Windows GUI exe, hence the quit-now file; my CHANGELOG line was swept into the bots commit c6c6d5d by a concurrent commit.
Full report: /tmp/claude-1000/s/928786603506/scratchpad/stage2c-report.md
