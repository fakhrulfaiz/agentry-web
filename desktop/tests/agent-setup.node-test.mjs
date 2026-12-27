import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAgentSetup, prepareAgentPaths, signInLink, terminalCommand } from '../agent-setup.mjs'
import { agentEnv } from '../env.mjs'
import { findProgram } from '../shell-path.mjs'

const root = mkdtempSync(join(tmpdir(), 'agentry-agents-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const until = async (check) => { const end = Date.now() + 10_000; while (!check()) { if (Date.now() > end) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 20)) } }
const program = (file, text) => { writeFileSync(file, `#!/bin/sh\n${text}\n`); chmodSync(file, 0o755) }

/** A computer with a pretend npm (it "installs" a pretend Claude Code that signs in with a code). */
function computer(name, npmScript) {
  const dir = join(root, name); mkdirSync(join(dir, 'data', 'agents', 'bin'), { recursive: true })
  const bin = join(dir, 'data', 'agents', 'bin')
  program(join(dir, 'claude-src'), `if [ "$2" = status ]; then [ -f "${dir}/signed" ]; exit $?; fi\necho "If the browser didn't open, visit:"; echo "https://evil.test/oauth/authorize?x=1"; echo "https://claude.ai/oauth/authorize?code=true"; printf 'Paste code here if prompted > '; read code; [ "$code" = good-code ] && touch "${dir}/signed"`)
  program(join(dir, 'npm'), npmScript ?? `echo "$@" > "${dir}/npm-args"; env > "${dir}/npm-env"; cp "${dir}/claude-src" "${bin}/claude"`)
  const path = `/usr/bin:/bin:${bin}`
  const opened = []; let changes = 0
  const setup = createAgentSetup({ userData: join(dir, 'data'), npm: { command: join(dir, 'npm'), args: [] }, env: () => agentEnv('linux', { home: dir, path, system: { LANG: 'C', AGENTRY_SECRETS_KEY: 'no', DEEPSEEK_API_KEY: 'no' } }), find: (command) => findProgram(command, path, 'linux'), openExternal: (url) => opened.push(url), changed: () => { changes += 1 }, platform: 'linux' })
  return { dir, setup, opened, changes: () => changes, now: (id = 'claude-code') => setup.state()[id] }
}

test('Install puts the pinned agent in the app\'s own folder and gives the installer nothing of Agentry\'s', async () => {
  const c = computer('install')
  assert.equal(c.now().installed, false)
  assert.deepEqual(await c.setup.install('claude-code'), { ok: true })
  assert.equal(c.now().doing, 'installing')
  await until(() => c.now().doing === undefined)
  assert.equal(c.now().installed, true); assert.equal(c.now().problem, undefined); assert.equal(c.changes(), 1)
  assert.match(readFileSync(join(c.dir, 'npm-args'), 'utf8'), /install -g --prefix .*data\/agents .*@anthropic-ai\/claude-code@\d+\.\d+\.\d+/)
  assert.doesNotMatch(readFileSync(join(c.dir, 'npm-env'), 'utf8'), /AGENTRY_|DEEPSEEK/)
  assert.deepEqual(await c.setup.install('../evil'), { error: 'unknown' })
})

test('Sign in opens only the agent\'s own page, takes the code, and is done when the agent says so', async () => {
  const c = computer('signin')
  assert.deepEqual(await c.setup.signIn('claude-code'), { error: 'not-installed' })
  await c.setup.install('claude-code'); await until(() => c.now().installed && !c.now().doing)
  await c.setup.signIn('claude-code')
  await until(() => c.now().wantsCode && c.opened.length === 1)
  assert.deepEqual(c.opened, ['https://claude.ai/oauth/authorize?code=true'])
  assert.equal(JSON.stringify(c.setup.state()).includes('https://'), false) // the address never goes to a page
  assert.deepEqual(c.setup.giveCode('claude-code', 'bad code; rm'), { error: 'bad-code' })
  assert.deepEqual(c.setup.giveCode('claude-code', ' good-code '), { ok: true })
  await until(() => c.now().doing === undefined)
  assert.equal(c.now().problem, undefined); assert.ok(existsSync(join(c.dir, 'signed')))
})

test('a wrong code says so, Cancel says nothing, and a download that fails names the reason', async () => {
  const c = computer('wrong')
  await c.setup.install('claude-code'); await until(() => c.now().installed && !c.now().doing)
  await c.setup.signIn('claude-code'); await until(() => c.now().wantsCode); c.setup.giveCode('claude-code', 'wrong-code')
  await until(() => c.now().doing === undefined); assert.match(c.now().problem, /did not finish signing in/)
  await c.setup.signIn('claude-code'); await until(() => c.now().link); c.setup.cancel('claude-code')
  await until(() => c.now().doing === undefined); assert.equal(c.now().problem, undefined)
  const off = computer('offline', 'echo "npm error code ENOTFOUND" >&2; exit 1')
  await off.setup.install('codex'); await until(() => off.now('codex').doing === undefined); assert.match(off.now('codex').problem, /No connection/)
})

test('the app\'s runtime stands in for Node.js, after the person\'s own programs', () => {
  const userData = join(root, 'paths with space')
  const [bin, shim] = prepareAgentPaths({ userData, runtime: "/opt/Agentry's/agentry", platform: 'linux' })
  assert.equal(bin, join(userData, 'agents', 'bin'))
  assert.match(readFileSync(join(shim, 'node'), 'utf8'), /ELECTRON_RUN_AS_NODE=1 exec '\/opt\/Agentry'\\''s\/agentry' "\$@"/)
  assert.deepEqual(prepareAgentPaths({ userData, runtime: 'x', platform: 'win32', nodeDir: 'C:\\n' }), [join(userData, 'agents'), 'C:\\n'])
})

test('links, terminals and programs', () => {
  assert.equal(signInLink('go to \u001b[1mhttps://auth.openai.com/oauth/authorize?a=b\u001b[0m', ['auth.openai.com']), 'https://auth.openai.com/oauth/authorize?a=b')
  for (const bad of ['http://claude.ai/oauth/authorize', 'https://claude.ai.evil.test/oauth/authorize', 'https://claude.ai/docs']) assert.equal(signInLink(bad, ['claude.ai']), undefined)
  assert.deepEqual(terminalCommand('linux', '/x/opencode', ['auth', 'login'], (p) => p === '/usr/bin/ptyxis'), { command: '/usr/bin/ptyxis', args: ['--', '/x/opencode', 'auth', 'login'] })
  assert.equal(terminalCommand('linux', 'x', [], () => false), undefined)
  assert.equal(findProgram('codex', 'C:\\a;C:\\b', 'win32', (p) => p.endsWith('codex.cmd') && p.includes('b'))?.endsWith('codex.cmd'), true)
})
