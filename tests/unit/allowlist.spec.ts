import { describe, expect, it } from 'vitest'
import { isAllowed } from '@/server/allowlist'

const ID = 'sesn_01HZX-abc_9'
const SCHEDULE = 'sched_01HZX-abc_9'
/** Subagent ids are Host session UUIDs. */
const SUB = '7a75cb0f-e29e-45e7-8c42-fbed08549897'
const SUBAGENT_ROUTES = [
  `/agents/sessions/${ID}/subagents`,
  `/agents/sessions/${ID}/subagents/${SUB}`,
  `/agents/sessions/${ID}/subagents/${SUB}/items`,
  `/agents/sessions/${ID}/subagents/${SUB}/turns`,
]

const SKILL = `skill_${'a'.repeat(32)}`

describe('skill routes', () => {
  it('rejects other methods and malformed skill ids', () => {
    expect(isAllowed('PUT', `/agents/skills/${SKILL}`)).toBe(false)
    expect(isAllowed('DELETE', '/agents/skills/not-a-skill')).toBe(false)
    expect(isAllowed('POST', `/agents/skills/${SKILL}/delete`)).toBe(false)
    expect(isAllowed('DELETE', '/agents/skills')).toBe(false)
  })
})

describe('isAllowed', () => {
  it.each([
    ['GET', '/agents'],
    ['GET', '/agents/agent_123'],
    ['GET', '/agents/tools'],
    ['GET', '/agents/tool_groups'],
    ['GET', '/agents/agent_123/tools'],
    ['GET', '/agents/presets'],
    ['POST', '/agents/presets'],
    ['POST', '/agents/presets/preset_abc'],
    ['DELETE', '/agents/presets/preset_abc'],
    ['GET', '/agents/environments/providers'],
    ['GET', '/agents/environments/runtimes'],
    ['GET', '/agents/environments/templates'],
    ['POST', '/agents/environments/templates'],
    ['POST', '/agents/environments/templates/tpl_1'],
    ['DELETE', '/agents/environments/templates/tpl_1'],
    ['GET', '/agents/environments'],
    ['POST', '/agents/environments'],
    ['GET', '/agents/environments/env_1'],
    ['POST', '/agents/environments/env_1'],
    ['DELETE', '/agents/environments/env_1'],
    ['GET', '/agents/environments/env_1/files'],
    ['POST', '/agents/environments/env_1/files'],
    ['GET', '/agents/environments/env_1/folders'],
    ['GET', '/agents/environments/env_1/ports'],
    ['GET', '/agents/environments/env_1/snapshots'],
    ['GET', '/agents/environments/env_1/network-log'],
    ['PUT', '/agents/environments/env_1/network'],
    ['POST', '/agents/environments/env_1/snapshots'],
    ['POST', '/agents/environments/env_1/restore'],
    ['DELETE', '/agents/environments/snapshots/snap_0123456789abcdef0123456789abcdef'],
    ['GET', '/agents/environments/snapshots'],
    ['GET', '/agents/environments/snapshots/snap_0123456789abcdef0123456789abcdef/content'],
    ['POST', '/agents/environments/snapshots/import'],
    ['POST', '/agents/environments/env_1/terminals'],
    ['DELETE', '/agents/environments/env_1/terminals/term_ab12'],
    ['POST', '/agents/environments/env_1/terminals/term_ab12/input'],
    ['POST', '/agents/environments/env_1/terminals/term_ab12/resize'],
    ['POST', '/agents/sessions'],
    ['GET', '/agents/sessions'],
    ['GET', `/agents/sessions/${ID}`],
    ['POST', `/agents/sessions/${ID}`],
    ['DELETE', `/agents/sessions/${ID}`],
    ['POST', `/agents/sessions/${ID}/events`],
    ['GET', `/agents/sessions/${ID}/items`],
    ['GET', `/agents/sessions/${ID}/turns`],
    ['GET', '/agents/skills'],
    ['POST', '/agents/files'],
    ['GET', '/agents/files/file_abc/content'],
    ['GET', '/agents/files/timg_ses_0123456789abcdef0123456789abcdef/content'],
    ['DELETE', '/agents/files/file_abc'],
    ['GET', '/agents/commands'],
    ['POST', `/agents/sessions/${ID}/commands/compact`],
    ['GET', `/agents/sessions/${ID}/artifacts`],
    ['GET', `/agents/sessions/${ID}/deliverables`],
    ['GET', `/agents/sessions/${ID}/apps`],
    ['PUT', `/agents/sessions/${ID}/apps/app_01HZX-abc`],
    ['GET', '/agents/schedules'],
    ['POST', '/agents/schedules'],
    ['GET', `/agents/schedules/${SCHEDULE}`],
    ['POST', `/agents/schedules/${SCHEDULE}`],
    ['DELETE', `/agents/schedules/${SCHEDULE}`],
    ['POST', `/agents/schedules/${SCHEDULE}/pause`],
    ['POST', `/agents/schedules/${SCHEDULE}/resume`],
    ['POST', `/agents/schedules/${SCHEDULE}/run`],
    ['GET', `/agents/schedules/${SCHEDULE}/runs`],
    ['GET', '/agents/skills/installed'],
    ['GET', '/agents/skills/computer'],
    ['POST', '/agents/skills/computer/my-notes'],
    ['GET', '/agents/coding-tools/claude-code/commands'],
    ['GET', '/agents/environments/env_1/skills'],
    ['GET', '/agents/environments/env_1/skills/hello'],
    ['GET', '/agents/skills/view/create-agent'],
    ['POST', '/agents/skills'],
    ['POST', '/agents/skills/import'],
    ['GET', `/agents/skills/${SKILL}`],
    ['POST', `/agents/skills/${SKILL}`],
    ['DELETE', `/agents/skills/${SKILL}`],
    ['POST', `/agents/skills/${SKILL}/activate`],
    ['POST', `/agents/skills/${SKILL}/update`],
  ])('allows %s %s', (method, path) => {
    expect(isAllowed(method, path)).toBe(true)
  })

  it('keeps sandbox skills read-only and traversal out', () => {
    expect(isAllowed('POST', '/agents/environments/env_1/skills')).toBe(false)
    expect(isAllowed('DELETE', '/agents/environments/env_1/skills/hello')).toBe(false)
    expect(isAllowed('GET', '/agents/environments/env_1/skills/..')).toBe(false)
  })

  it('accepts a lowercase method and a trailing slash', () => {
    expect(isAllowed('get', '/agents/')).toBe(true)
  })

  it('keeps the port preview proxy out of the allow-list (only the preview route serves it)', () => {
    expect(isAllowed('GET', '/agents/environments/env_1/ports/8765')).toBe(false)
    expect(isAllowed('GET', '/agents/environments/env_1/ports/8765/index.html')).toBe(false)
    expect(isAllowed('POST', '/agents/environments/env_1/ports')).toBe(false)
  })

  it('rejects traversal and non-allow-listed paths', () => {
    for (const path of [
      '/v1/agents/../admin',
      '/agents/../admin',
      '/agents/sessions/../../admin',
      '/agents/./sessions',
      '/agents/sessions/a%2Fb',
      '/agents/sessions/a%2fb/events',
      '/agents%2Fsessions',
      '/agents/sessions/%2e%2e',
      '/admin/v1/sessions',
      '/v1/agents',
      'http://evil/x',
      '//evil/x',
      'agents',
      '',
      '/agents//sessions',
      '/agents\\sessions',
      '/agents/sessions?x=1',
      '/agents/sessions/x/events/extra',
    ]) {
      expect(isAllowed('GET', path), path).toBe(false)
      expect(isAllowed('POST', path), path).toBe(false)
    }
  })

  it('never treats a reserved name as an agent id', () => {
    // These resolve to their own routes (session list, tools list), not GET /agents/{id}.
    expect(isAllowed('GET', '/agents/sessions')).toBe(true)
    expect(isAllowed('GET', '/agents/tools')).toBe(true)
    expect(isAllowed('POST', '/agents/tools')).toBe(false)
    // `presets` and `tool_groups` are routes, never agent ids.
    expect(isAllowed('GET', '/agents/presets/tools')).toBe(false)
    expect(isAllowed('GET', '/agents/tool_groups/tools')).toBe(false)
    expect(isAllowed('POST', '/agents/tool_groups')).toBe(false)
    expect(isAllowed('DELETE', '/agents/presets')).toBe(false)
  })

  it.each(SUBAGENT_ROUTES)('allows GET %s (subagent activity) and no other method', (path) => {
    expect(isAllowed('GET', path)).toBe(true)
    for (const method of ['POST', 'DELETE', 'PUT', 'PATCH']) expect(isAllowed(method, path)).toBe(false)
  })

  it('rejects traversal and bad ids on the subagent routes', () => {
    for (const path of [
      `/agents/sessions/${ID}/subagents/..`,
      `/agents/sessions/${ID}/subagents/../items`,
      `/agents/sessions/${ID}/subagents/%2e%2e/items`,
      `/agents/sessions/${ID}/subagents/a%2Fb/items`,
      `/agents/sessions/${ID}/subagents/${SUB}/events`,
      `/agents/sessions/${ID}/subagents/${SUB}/turns/turn_1`,
      `/agents/sessions/${ID}/subagents/${SUB}/turns/turn_1/items`,
      `/agents/sessions/${ID}/subagents/${SUB}/items/extra`,
      `/agents/sessions/../subagents/${SUB}`,
      `/agents/sessions/${ID}/subagents//items`,
    ]) {
      expect(isAllowed('GET', path), path).toBe(false)
    }
  })

  it('allows GET on the turn-changes routes only, with numeric indexes', () => {
    for (const path of [`/agents/sessions/${ID}/changes`, `/agents/sessions/${ID}/turns/turn_12/changes`, `/agents/sessions/${ID}/turns/turn_12/changes/3`]) {
      expect(isAllowed('GET', path), path).toBe(true)
      expect(isAllowed('POST', path), path).toBe(false)
      expect(isAllowed('DELETE', path), path).toBe(false)
    }
    for (const path of [
      `/agents/sessions/${ID}/turns/turn_12/changes/abc`,
      `/agents/sessions/${ID}/turns/turn_12/changes/-1`,
      `/agents/sessions/${ID}/turns/turn_12/changes/123456`,
      `/agents/sessions/${ID}/turns/turn_12/changes/1/x`,
      `/agents/sessions/${ID}/turns/..%2F/changes`,
    ]) expect(isAllowed('GET', path), path).toBe(false)
  })

  it('allows POST, and only POST, on Undo and Redo', () => {
    for (const path of [`/agents/sessions/${ID}/turns/turn_12/changes/undo`, `/agents/sessions/${ID}/turns/turn_12/changes/redo`]) {
      expect(isAllowed('POST', path), path).toBe(true)
      expect(isAllowed('GET', path), path).toBe(false)
    }
  })

  it('serves session artifacts only through the list rule (bytes have their own validated route)', () => {
    expect(isAllowed('GET', `/agents/sessions/${ID}/artifacts`)).toBe(true)
    expect(isAllowed('POST', `/agents/sessions/${ID}/artifacts`)).toBe(false)
    for (const path of [
      `/agents/sessions/${ID}/artifacts/report.docx`,
      `/agents/sessions/${ID}/artifacts/a/b/notes.md`,
      '/agents/artifacts',
      '/agents/artifacts/art_1/content',
    ]) {
      expect(isAllowed('GET', path), path).toBe(false)
    }
  })

  it('treats schedules as a reserved collection, never an agent id', () => {    expect(isAllowed('GET', '/agents/schedules')).toBe(true)
    expect(isAllowed('POST', '/agents/schedules')).toBe(true)
    expect(isAllowed('DELETE', '/agents/schedules')).toBe(false)
  })

  it('rejects other methods, traversal and bad ids on the schedule routes', () => {
    for (const path of [
      `/agents/schedules/${SCHEDULE}/other`,
      `/agents/schedules/${SCHEDULE}/pause/extra`,
      `/agents/schedules/a%2Fb`,
      '/agents/schedules/..',
      '/agents/schedules/../run',
      '/agents/schedules//runs',
    ]) {
      expect(isAllowed('GET', path), path).toBe(false)
      expect(isAllowed('POST', path), path).toBe(false)
    }
    expect(isAllowed('GET', `/agents/schedules/${SCHEDULE}/pause`)).toBe(false)
    expect(isAllowed('POST', `/agents/schedules/${SCHEDULE}/runs`)).toBe(false)
    expect(isAllowed('DELETE', `/agents/schedules/${SCHEDULE}/run`)).toBe(false)
  })

  it('rejects methods outside the allow-list', () => {
    expect(isAllowed('PUT', '/agents/agent_1')).toBe(false)
    expect(isAllowed('DELETE', '/agents')).toBe(false)
    // Saved agents: create, update and delete are allowed; the reserved route names are never agent ids.
    expect(isAllowed('POST', '/agents')).toBe(true)
    expect(isAllowed('DELETE', '/agents/agent_1')).toBe(true)
    expect(isAllowed('POST', '/agents/tools')).toBe(false)
    expect(isAllowed('PUT', `/agents/sessions/${ID}`)).toBe(false)
    expect(isAllowed('PATCH', `/agents/sessions/${ID}`)).toBe(false)
    expect(isAllowed('GET', `/agents/sessions/${ID}/events`)).toBe(false)
    expect(isAllowed('DELETE', '/agents/sessions')).toBe(false)
    expect(isAllowed('TRACE', '/agents')).toBe(false)
    expect(isAllowed('', '/agents')).toBe(false)
  })
})

describe('sandbox routes', () => {
  it('keep file bytes off the proxy and refuse methods the page does not use', () => {
    expect(isAllowed('GET', '/agents/environments/env_1/files/a.txt')).toBe(false)
    expect(isAllowed('POST', '/agents/environments/providers')).toBe(false)
    // Snapshot ids are `snap_<32 hex>`; single-snapshot reads are not used by the page.
    expect(isAllowed('DELETE', '/agents/environments/snapshots/snap_1')).toBe(false)
    expect(isAllowed('DELETE', '/agents/environments/snapshots/env_1')).toBe(false)
    expect(isAllowed('GET', '/agents/environments/snapshots/snap_0123456789abcdef0123456789abcdef')).toBe(false)
    expect(isAllowed('GET', '/agents/environments/snapshots/snap_1/content')).toBe(false)
    expect(isAllowed('GET', '/agents/environments/snapshots/env_1/content')).toBe(false)
    expect(isAllowed('POST', '/agents/environments/snapshots')).toBe(false)
    expect(isAllowed('PUT', '/agents/environments/snapshots/import')).toBe(false)
    expect(isAllowed('GET', '/agents/environments/snapshots/import')).toBe(false)
    expect(isAllowed('PUT', '/agents/environments/env_1/snapshots')).toBe(false)
    expect(isAllowed('POST', '/agents/environments/env_1/network-log')).toBe(false)
    expect(isAllowed('DELETE', '/agents/environments/env_1/restore')).toBe(false)
    expect(isAllowed('POST', '/agents/environments/runtimes')).toBe(false)
    expect(isAllowed('DELETE', '/agents/environments')).toBe(false)
  })

  it('allow start, stop and reset by POST only', () => {
    for (const action of ['start', 'stop', 'reset']) {
      expect(isAllowed('POST', `/agents/environments/env_1/${action}`)).toBe(true)
      expect(isAllowed('GET', `/agents/environments/env_1/${action}`)).toBe(false)
    }
    expect(isAllowed('POST', '/agents/environments/env_1/destroy')).toBe(false)
  })
})

describe('browser take-over routes', () => {
  it('allows POST control and input on a session, nothing else', () => {
    expect(isAllowed('POST', `/agents/sessions/${ID}/browser/control`)).toBe(true)
    expect(isAllowed('POST', `/agents/sessions/${ID}/browser/input`)).toBe(true)
    expect(isAllowed('GET', `/agents/sessions/${ID}/browser/control`)).toBe(false)
    expect(isAllowed('POST', `/agents/sessions/${ID}/browser/devtools`)).toBe(false)
    expect(isAllowed('POST', '/agents/sessions/../browser/input')).toBe(false)
  })
})

describe('background job routes', () => {
  it('allows the list, one job and Stop, and nothing else', () => {
    expect(isAllowed('POST', `/agents/sessions/${ID}/approval_mode`)).toBe(true)
    expect(isAllowed('GET', `/agents/sessions/${ID}/approval_mode`)).toBe(false)
    expect(isAllowed('GET', `/agents/sessions/${ID}/jobs`)).toBe(true)
    expect(isAllowed('GET', `/agents/sessions/${ID}/jobs/bash-3f2a9c1e`)).toBe(true)
    expect(isAllowed('POST', `/agents/sessions/${ID}/jobs/bash-3f2a9c1e/kill`)).toBe(true)
    expect(isAllowed('POST', `/agents/sessions/${ID}/jobs`)).toBe(false)
    expect(isAllowed('DELETE', `/agents/sessions/${ID}/jobs/bash-1`)).toBe(false)
    expect(isAllowed('GET', `/agents/sessions/${ID}/jobs/bash-1/kill`)).toBe(false)
    expect(isAllowed('POST', `/agents/sessions/${ID}/jobs/bash.1/kill`)).toBe(false)
  })
})

describe('bot and room routes', () => {
  it.each([
    ['GET', '/bots'],
    ['POST', '/bots'],
    ['GET', '/bots/agent_1'],
    ['DELETE', '/bots/agent_1'],
    ['POST', '/bots/agent_1/update'],
    ['GET', '/rooms'],
    ['POST', '/rooms'],
    ['GET', '/rooms/room_1'],
    ['GET', '/rooms/room_1/messages'],
    ['POST', '/rooms/room_1/messages'],
    ['POST', '/rooms/room_1/messages/msg_1/send_now'],
    ['POST', '/rooms/room_1/stop'],
  ])('allows %s %s (paths are relative to /v1)', (method, path) => {
    expect(isAllowed(method, path)).toBe(true)
  })

  it('rejects traversal, wrong methods and extra segments', () => {
    for (const path of ['/bots/../agents', '/rooms/../agents', '/bots/a%2Fb', '/rooms/a%2Fb', '/bots/..', '/rooms/..']) {
      expect(isAllowed('GET', path), path).toBe(false)
      expect(isAllowed('POST', path), path).toBe(false)
    }
    expect(isAllowed('PUT', '/bots/agent_1')).toBe(false)
    expect(isAllowed('POST', '/bots/agent_1')).toBe(false)
    expect(isAllowed('DELETE', '/bots/agent_1/update')).toBe(false)
    expect(isAllowed('POST', '/rooms/room_1/handoff')).toBe(false)
    expect(isAllowed('DELETE', '/rooms/room_1/messages')).toBe(false)
    expect(isAllowed('PUT', '/rooms/room_1')).toBe(false)
    expect(isAllowed('GET', '/rooms/room_1/stop')).toBe(false)
    expect(isAllowed('POST', '/rooms/room_1/messages/extra')).toBe(false)
  })

  it('allows the Vault routes and never reads vault as an agent id', () => {
    expect(isAllowed('GET', '/agents/vault/secrets')).toBe(true)
    expect(isAllowed('PUT', '/agents/vault/secrets/GITHUB_TOKEN')).toBe(true)
    expect(isAllowed('DELETE', '/agents/vault/secrets/GITHUB_TOKEN')).toBe(true)
    expect(isAllowed('POST', '/agents/vault/secrets/GITHUB_TOKEN')).toBe(false)
    expect(isAllowed('POST', '/agents/vault/requests/appr_1')).toBe(true)
    expect(isAllowed('GET', '/agents/vault/secrets/GITHUB_TOKEN')).toBe(false)
    expect(isAllowed('GET', '/agents/vault')).toBe(false)
  })

  it('allows the Usage and Problems routes with their methods only', () => {
    expect(isAllowed('GET', '/agents/usage')).toBe(true)
    expect(isAllowed('POST', '/agents/usage')).toBe(false)
    expect(isAllowed('PUT', '/agents/usage/prices')).toBe(true)
    expect(isAllowed('PUT', '/agents/usage/limits')).toBe(true)
    expect(isAllowed('DELETE', '/agents/usage/limits')).toBe(false)
    expect(isAllowed('GET', '/agents/problems')).toBe(true)
    expect(isAllowed('POST', '/agents/problems/prob_1/dismiss')).toBe(true)
    expect(isAllowed('POST', '/agents/problems/prob_1/retry')).toBe(true)
    expect(isAllowed('GET', '/agents/problems/prob_1/retry')).toBe(false)
    expect(isAllowed('DELETE', '/agents/problems')).toBe(false)
  })

  it('allows Notifications, Published and Replay routes with their methods only', () => {
    expect(isAllowed('GET', '/agents/notifications')).toBe(true)
    expect(isAllowed('PUT', '/agents/notifications')).toBe(true)
    expect(isAllowed('POST', '/agents/notifications')).toBe(false)
    expect(isAllowed('POST', '/agents/notifications/test')).toBe(true)
    expect(isAllowed('GET', '/agents/notifications/test')).toBe(false)
    expect(isAllowed('POST', '/agents/notifications/press')).toBe(true)
    expect(isAllowed('GET', '/agents/notifications/press')).toBe(false)
    expect(isAllowed('GET', '/agents/published')).toBe(true)
    expect(isAllowed('DELETE', '/agents/published/site_1')).toBe(true)
    expect(isAllowed('GET', '/agents/published/destinations')).toBe(true)
    expect(isAllowed('PUT', '/agents/published/site_1/domain')).toBe(true)
    expect(isAllowed('DELETE', '/agents/published/site_1/domain')).toBe(false)
    expect(isAllowed('POST', '/agents/published')).toBe(false)
    expect(isAllowed('GET', '/agents/bots/bot_1/replays')).toBe(true)
    expect(isAllowed('GET', '/agents/bots/bot_1/replays/rp_1/video')).toBe(true)
    expect(isAllowed('GET', '/agents/bots/bot_1/replays/rp_1/steps')).toBe(true)
    expect(isAllowed('DELETE', '/agents/bots/bot_1/replays/rp_1')).toBe(true)
    expect(isAllowed('POST', '/agents/bots/bot_1/replays/rp_1')).toBe(false)
    expect(isAllowed('DELETE', '/agents/bots/bot_1/replays/rp_1/video')).toBe(false)
  })
})

describe('MCP server and Vault source routes', () => {
  it('allows add, remove and test, and never reads mcp_servers as an agent id', () => {
    expect(isAllowed('POST', '/agents/agent_1/mcp_servers')).toBe(true)
    expect(isAllowed('DELETE', '/agents/agent_1/mcp_servers/linear')).toBe(true)
    expect(isAllowed('POST', '/agents/mcp_servers/test')).toBe(true)
    expect(isAllowed('GET', '/agents/agent_1/mcp_servers')).toBe(false)
    expect(isAllowed('POST', '/agents/mcp_servers/mcp_servers')).toBe(false)
  })
  it('allows the Bitwarden source routes only', () => {
    expect(isAllowed('GET', '/agents/vault/sources')).toBe(true)
    expect(isAllowed('PUT', '/agents/vault/sources/bitwarden')).toBe(true)
    expect(isAllowed('DELETE', '/agents/vault/sources/bitwarden')).toBe(true)
    expect(isAllowed('POST', '/agents/vault/sources/bitwarden/refresh')).toBe(true)
    expect(isAllowed('GET', '/agents/vault/sources/bitwarden/items')).toBe(true)
    expect(isAllowed('PUT', '/agents/vault/sources/other')).toBe(false)
    expect(isAllowed('GET', '/agents/vault/sources/bitwarden')).toBe(false)
  })
})
