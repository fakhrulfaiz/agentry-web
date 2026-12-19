// Loaded into every child (`--import`). When the shell that started it is gone (crash, SIGKILL), the child and
// everything it started (the child leads its own process group on POSIX) end within a few seconds.
const parent = Number(process.env.AGENTRY_PARENT_PID)
if (Number.isInteger(parent) && parent > 1) {
  const gone = () => {
    try {
      process.kill(parent, 0)
      return false
    } catch (error) {
      return error.code !== 'EPERM'
    }
  }
  const timer = setInterval(() => {
    if (!gone()) return
    if (process.platform !== 'win32' && process.env.AGENTRY_GUARD_GROUP === '1') {
      try { process.kill(-process.pid, 'SIGKILL') } catch { /* fall through */ }
    }
    process.exit(0)
  }, 2000)
  timer.unref()
}
