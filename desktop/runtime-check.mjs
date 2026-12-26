// DSH's host only boots on Electron builds in its fingerprint table (spike 2026-12-19). The shell is pinned to one of
// them; this stops with a clear message if it ever is not. Re-check the table when the DSH pin moves.
export const SUPPORTED_ELECTRON = ['43.0.0', '44.0.0', '44.7.0', '44.11.5', '45.0.0-alpha.6']

/** @returns {string | null} an error message, or null when the runtime is supported */
export function runtimeProblem(version = process.versions.electron) {
  if (!version) return 'Agentry must run inside Electron'
  if (SUPPORTED_ELECTRON.includes(version)) return null
  return `Electron ${version} is not supported by the DSH host (supported: ${SUPPORTED_ELECTRON.join(', ')})`
}
