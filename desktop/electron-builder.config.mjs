// electron-builder configuration for the Agentry desktop app. Run `pnpm desktop:build` (scripts/desktop-assemble.sh
// first fills desktop/resources/, then this packs it).
//
// Verified here (Linux x64, WSL2): `dir` (linux-unpacked) and AppImage build; the unpacked app runs the smoke test.
// NOT verified: the Windows NSIS installer and the macOS dmg are configured only. No Windows or macOS machine
// was available, so neither has been built or run. No signing, notarisation or auto-update (Stage 4).
//
// `asar: false`: the children are started from files on disk (guard.mjs is loaded with `--import`), and the DSH native
// addon must live outside an archive. The app's own code is tiny next to the bundles.
// A top-level node_modules inside an extraResources copy is dropped by electron-builder, so each bundle's
// node_modules is its own entry (spike 2026-12-19).
export default {
  appId: 'dev.agentry.desktop',
  productName: 'Agentry',
  electronVersion: '44.11.5',
  asar: false,
  directories: { output: 'dist' },
  files: ['*.mjs', '*.cjs', '!electron-builder.config.mjs', 'pages/**', 'firstrun/**', 'assets/**', 'package.json'],

  extraResources: [
    { from: 'resources/dsh/node_modules', to: 'dsh/node_modules' },
    { from: 'resources/plugin/node_modules', to: 'plugin/node_modules' },
    { from: 'resources/web/node_modules', to: 'web/node_modules' },
    { from: 'resources/web', to: 'web', filter: ['**/*', '.next/**', '!node_modules/**'] },
  ],
  linux: { target: ['dir', 'AppImage'], category: 'Utility', icon: 'assets/icon.png', executableName: 'agentry' },
  win: { target: ['nsis'], icon: 'assets/icon.png' },
  mac: { target: ['dmg'], category: 'public.app-category.productivity', icon: 'assets/icon.png' },
  nsis: { oneClick: true, perMachine: false },
  npmRebuild: false,
}
