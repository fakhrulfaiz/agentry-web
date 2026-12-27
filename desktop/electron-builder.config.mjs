// electron-builder configuration for the Agentry desktop app. Run `pnpm desktop:build` (scripts/desktop-assemble.sh
// first fills desktop/resources/, then this packs it).
//
// Verified here (Linux x64, WSL2): `dir` (linux-unpacked) and AppImage build; the unpacked app runs the smoke test.
// Windows: `--win --dir` (win-unpacked) built from WSL and smoke-tested through interop (docs/desktop.md); the NSIS installer
// is built by .github/workflows/desktop.yml on a Windows runner and has not been run. The macOS dmg is configured only. No signing, notarisation or auto-update (Stage 4).
//
// `asar: false`: the children are started from files on disk (guard.mjs is loaded with `--import`), and the DSH native
// addon must live outside an archive. The app's own code is tiny next to the bundles.
// A top-level node_modules inside an extraResources copy is dropped by electron-builder, so each bundle's
// node_modules is its own entry (spike 2026-12-19).
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// resources/node/node.exe exists only in a win32 assembly (scripts/desktop-assemble.sh --target win32): the API host runs on it.
const here = dirname(fileURLToPath(import.meta.url))
const nodeResource = existsSync(join(here, 'resources', 'node', 'node.exe')) ? [{ from: 'resources/node', to: 'node' }] : []
// The screen helper (cua-driver, Linux x64 only: scripts/desktop-assemble.sh) for DSH's cua-driver adapter; absent: no Linux screen.
const screenResource = existsSync(join(here, 'resources', 'cua')) ? [{ from: 'resources/cua', to: 'cua' }] : []

export default {
  appId: 'dev.agentry.desktop',
  productName: 'Agentry',
  electronVersion: '44.11.5',
  asar: false,
  directories: { output: 'dist' },
  files: ['*.mjs', '*.cjs', '!electron-builder.config.mjs', '!installer.nsh', '!installer-unpack.nsh', 'pages/**', 'firstrun/**', 'assets/**', 'package.json'],

  extraResources: [
    { from: 'sandbox-setup', to: 'sandbox-setup' },
    { from: 'resources/dsh/node_modules', to: 'dsh/node_modules' },
    // Inside `dsh`: the API then finds DSH's own packages by the ordinary lookup, one copy of each (as in the server image).
    { from: 'resources/dsh/plugin/node_modules', to: 'dsh/plugin/node_modules' },
    { from: 'resources/web/node_modules', to: 'web/node_modules' },
    { from: 'resources/web', to: 'web', filter: ['**/*', '.next/**', '!node_modules/**'] },
    { from: 'resources/sandbox', to: 'sandbox' },
    ...nodeResource,
    ...screenResource,
    // Agentry Link's parts, for Share this computer (share-windows.mjs).
    { from: 'resources/link/node_modules', to: 'link/node_modules' },
    { from: 'resources/link', to: 'link', filter: ['**/*', '!node_modules/**'] },
  ],
  // The default list plus the sound library Electron loads (named libasound2t64 from Ubuntu 24.04).
  deb: { depends: ['libgtk-3-0', 'libnotify4', 'libnss3', 'libxss1', 'libxtst6', 'xdg-utils', 'libatspi2.0-0', 'libuuid1', 'libsecret-1-0', 'libasound2t64 | libasound2'], recommends: ['libappindicator3-1', 'bubblewrap', 'socat'] },
  // bubblewrap and socat fence what agents run on this computer.
  rpm: { fpm: ['--rpm-tag', 'Recommends: bubblewrap', '--rpm-tag', 'Recommends: socat', '--rpm-posttrans', join(here, 'rpm-posttrans.sh')] },
  linux: { target: ['dir', 'AppImage', 'rpm', 'deb'], artifactName: 'Agentry-${version}.${ext}', category: 'Utility', icon: 'assets/icons', executableName: 'agentry', syncDesktopName: true },
  win: { target: ['nsis'], icon: 'assets/icon.png' },
  mac: { target: ['dmg'], category: 'public.app-category.productivity', icon: 'assets/icon.png' },
  nsis: { include: 'installer.nsh', oneClick: true, perMachine: false, artifactName: 'Agentry-Setup-${version}.${ext}' },
  npmRebuild: false,
}
