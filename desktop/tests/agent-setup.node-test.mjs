import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAgentSetup, prepareAgentPaths, signInLink, terminalCommand } from '../agent-setup.mjs'
import { agentEnv } from '../env.mjs'
import { createLatest, installedBy, isNewer } from '../agent-versions.mjs'
import { findProgram, ownPrograms } from '../shell-path.mjs'

const root = mkdtempSync(join(tmpdir(), 'agentry-agents-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const until = async (check) => { const end = Date.now() + 10_000; while (!check()) { if (Date.now() > end) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 20)) } }
const program = (file, text) => { writeFileSync(file, `#!/bin/sh\n${text}\n`); chmodSync(file, 0o755) }

/** A computer with a pretend npm (it "installs" a pretend Claude Code that signs in with a code). */
function computer(name, npmScript, { latest = '9.9.9', first = [] } = {}) {
  const dir = join(root, name); mkdirSync(join(dir, 'data', 'agents', 'bin'), { recursive: true })
  const bin = join(dir, 'data', 'agents', 'bin')
  program(join(dir, 'claude-src'), `if [ "$2" = status ]; then [ -f "${dir}/signed" ]; exit $?; fi\necho "If the browser didn't open, visit:"; echo "https://evil.test/oauth/authorize?x=1"; echo "https://claude.ai/oauth/authorize?code=true"; printf 'Paste code here if prompted > '; read code; [ "$code" = good-code ] && touch "${dir}/signed"`)
  program(join(dir, 'npm'), npmScript ?? `echo "$@" > "${dir}/npm-args"; env > "${dir}/npm-env"; cp "${dir}/claude-src" "${bin}/claude"`)
  const path = [...first.map((folder) => join(dir, folder)), '/usr/bin', '/bin', bin].join(':')
  const fetch = async () => Response.json({ version: latest })
  const opened = []; let changes = 0
  const setup = createAgentSetup({ userData: join(dir, 'data'), npm: { command: join(dir, 'npm'), args: [] }, env: () => agentEnv('linux', { home: dir, path, system: { LANG: 'C', AGENTRY_SECRETS_KEY: 'no', DEEPSEEK_API_KEY: 'no' } }), find: (command) => findProgram(command, path, 'linux'), openExternal: (url) => opened.push(url), changed: () => { changes += 1 }, home: dir, fetch, platform: 'linux' })
  return { dir, bin, setup, opened, changes: () => changes, now: (id = 'claude-code') => setup.state()[id] }
}

test('Install puts the newest agent in the app\'s own folder and gives the installer nothing of Agentry\'s', async () => {
  const c = computer('install')
  assert.equal(c.now().installed, false)
  assert.deepEqual(await c.setup.install('claude-code'), { ok: true })
  assert.equal(c.now().doing, 'installing')
  await until(() => c.now().doing === undefined)
  assert.equal(c.now().installed, true); assert.equal(c.now().problem, undefined); assert.equal(c.changes(), 1)
  assert.match(readFileSync(join(c.dir, 'npm-args'), 'utf8'), /install -g --prefix .*data\/agents .*@anthropic-ai\/claude-code@latest/)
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

test('Update brings each agent to its newest version the way it was installed', async () => {
  const says = (version) => `[ "$1" = --version ] && echo "${version} (Claude Code)"`
  // This app's own copy: with npm, into its own folder.
  const own = computer('update-own', `echo "$@" > "$HOME/npm-args"; printf '#!/bin/sh\necho 9.9.9' > "$HOME/data/agents/bin/claude"`)
  program(join(own.bin, 'claude'), says('2.1.353'))
  assert.deepEqual(await own.setup.versions(), { 'claude-code': { version: '2.1.353', latest: '9.9.9', canUpdate: true } })
  await own.setup.update('claude-code'); assert.equal(own.now().doing, 'updating'); await until(() => !own.now().doing)
  assert.equal(own.now().problem, undefined); assert.match(readFileSync(join(own.dir, 'npm-args'), 'utf8'), /--prefix .*data\/agents .*claude-code@latest/)
  assert.deepEqual(await own.setup.versions(), { 'claude-code': { version: '9.9.9' } })
  // The person's own, from its own installer: its updater, and it comes before the app's copy.
  const theirs = computer('update-theirs', 'touch "$HOME/npm-ran"', { first: ['.local/share/claude/versions'] })
  mkdirSync(join(theirs.dir, '.local/share/claude/versions'), { recursive: true })
  const file = join(theirs.dir, '.local/share/claude/versions/claude')
  program(join(theirs.bin, 'claude'), says('2.1.353'))
  program(file, `if [ "$1" = update ]; then touch "$HOME/updated"; exit 0; fi\n[ -f "$HOME/updated" ] && echo 9.9.9 || echo 2.1.358`)
  assert.equal((await theirs.setup.versions())['claude-code'].version, '2.1.358')
  await theirs.setup.update('claude-code'); await until(() => !theirs.now().doing)
  assert.equal(theirs.now().problem, undefined); assert.equal(existsSync(join(theirs.dir, 'npm-ran')), false)
  // Installed in a way we do not know: said, not touched. In use: said in words.
  const odd = computer('update-odd', undefined, { first: ['odd'] }); mkdirSync(join(odd.dir, 'odd')); program(join(odd.dir, 'odd', 'claude'), says('2.1.0'))
  assert.equal((await odd.setup.versions())['claude-code'].canUpdate, false)
  await odd.setup.update('claude-code'); await until(() => !odd.now().doing); assert.match(odd.now().problem, /the way you installed it/)
  const busy = computer('update-busy', 'echo "npm error code EBUSY" >&2; exit 1'); program(join(busy.bin, 'claude'), says('2.1.0'))
  await busy.setup.update('claude-code'); await until(() => !busy.now().doing); assert.match(busy.now().problem, /in use/)
})

test('how a program came here is read from where it is', () => {
  const claude = { pkg: '@anthropic-ai/claude-code', ownPath: /\/\.local\/bin\/claude\.exe$|\/\.local\/share\/claude\//iu }
  const by = (file, target = file, exists = () => false) => installedBy(claude, file, { prefix: 'C:\\Users\\Ann\\AppData\\Roaming\\Agentry\\agents', real: () => target, exists })
  assert.deepEqual(by('C:\\Users\\Ann\\.local\\bin\\claude.exe'), { by: 'own' })
  assert.deepEqual(by('C:\\Users\\Ann\\AppData\\Roaming\\Agentry\\agents\\claude.cmd'), { by: 'app' })
  assert.deepEqual(by('/home/ann/.local/bin/claude', '/home/ann/.local/share/claude/versions/2.1.358'), { by: 'own' })
  assert.deepEqual(by('/usr/local/bin/claude', '/usr/local/lib/node_modules/@anthropic-ai/claude-code/cli.js'), { by: 'npm', prefix: '/usr/local' })
  assert.deepEqual(by('/opt/homebrew/bin/claude', '/opt/homebrew/lib/node_modules/@anthropic-ai/claude-code/cli.js'), { by: 'other' })
  assert.deepEqual(by('/home/ann/.bun/bin/claude'), { by: 'bun' })
  assert.deepEqual(ownPrograms('/home/ann'), ['/home/ann/.local/bin', '/home/ann/.opencode/bin'])
  assert.equal(isNewer('2.1.10', '2.1.9'), true); assert.equal(isNewer('2.1.9', '2.1.9'), false)
})

test('the newest version is asked once an hour, and a server that does not answer means none', async () => {
  let asked = 0; let clock = 0
  const latest = createLatest({ home: root, now: () => clock, fetch: async (url) => { asked += 1; if (asked === 1) throw new Error('offline'); return url.includes('claude.ai') ? new Response('2.1.358\n') : Response.json({ version: '1.2.3' }) } })
  const agent = { pkg: '@anthropic-ai/claude-code' }
  assert.equal(await latest.of('claude-code', agent, 'own'), undefined)
  clock += 6 * 60_000; assert.equal(await latest.of('claude-code', agent, 'own'), '2.1.358')
  await latest.of('claude-code', agent, 'own'); assert.equal(asked, 2)
  assert.equal(await latest.of('claude-code', agent, 'app'), '1.2.3')
})
