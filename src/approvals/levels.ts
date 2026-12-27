/** Approval levels: names, plain-words help, and readable Always-allow keys. Client-safe and pure. */
import type { ApprovalMode } from '@/api/types'
import { familyTitle } from '@/chat/family-tools'

export const APPROVAL_LEVELS: { value: ApprovalMode; title: string; short: string; description: string }[] = [
  { value: 'ask', title: 'Ask', short: 'Ask', description: 'Asks before commands, file changes and apps that change things.' },
  { value: 'edits', title: 'Auto-accept edits', short: 'Edits', description: 'Changes files in its workspace without asking; still asks before commands and apps.' },
  { value: 'full', title: 'Full access', short: 'Full access', description: 'Never asks, except before signing in, using a secret, publishing or using your own computer.' },
]

export const MAX_ALWAYS_ALLOW = 50

/** The level a value names; anything unknown reads as Ask. */
export function approvalModeOf(value: string | null | undefined): ApprovalMode {
  return value === 'edits' || value === 'full' ? value : 'ask'
}

/**
 * A remembered key in plain words: `cmd:npm test` -> Run `npm test`; `composio:GMAIL_SEND_EMAIL` -> Gmail: send email;
 * `tool:x` -> x; `tool:x@workspace-write` -> x (workspace-write). Several keys joined with ", " read joined the same way.
 */
export function describeAllowKey(key: string): string {
  if (key.includes(', ') && !key.startsWith('cmd:') && !key.startsWith('cmd-outside:') && !key.startsWith('computer')) return key.split(', ').map(describeAllowKey).join(', ')
  const at = key.indexOf(':')
  if (at < 0) return key
  const kind = key.slice(0, at)
  const rest = key.slice(at + 1)
  if (kind === 'cmd') return `Run \`${rest}\``
  if (kind === 'cmd-outside') return `Run \`${rest}\` outside the folder`
  if (kind === 'tool') {
    // One tool that stands for many (`agentry_workflows.run_step`): the family, then what it does.
    const [family = '', inner] = rest.split('.')
    const title = inner === undefined ? null : familyTitle(family, inner)
    if (title !== null) return title
    const target = rest.indexOf('@')
    return target < 0 ? rest : `${rest.slice(0, target)} (${rest.slice(target + 1)})`
  }
  // `computer:<id>:<name>`: one of the person's own computers.
  if (kind === 'computer') return `Use ${rest.slice(rest.indexOf(':') + 1)}`
  // `computer-app:<id>:<exe>:<Excel on Laptop>`: one program of it.
  if (kind === 'computer-app') return `Use ${rest.split(':').slice(2).join(':')}`
  if (kind === 'composio') {
    const words = rest.toLowerCase().split('_').filter(Boolean)
    const [app = '', ...action] = words
    if (app === '') return rest
    const name = app.charAt(0).toUpperCase() + app.slice(1)
    return action.length === 0 ? name : `${name}: ${action.join(' ')}`
  }
  return key
}
