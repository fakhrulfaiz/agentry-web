/** How a channel platform is shown: its logo, its status words, and the words of its setup fields. */
import type { ChannelAdapterStatus, ChannelSetupField, ChannelSetupSchema } from '@/api/types'

/** Composio logo slugs. A platform not listed gets a letter avatar: the logo host answers unknown slugs with a blank mark. */
export const CHANNEL_LOGOS: Record<string, string> = {
  telegram: 'telegram', slack: 'slack', discord: 'discord', whatsapp: 'whatsapp', gmail: 'gmail', github: 'github',
  gitlab: 'gitlab', linear: 'linear', notion: 'notion', instagram: 'instagram', messenger: 'facebook',
  teams: 'microsoft_teams', gchat: 'googlechat', twilio: 'twilio', twitch: 'twitch', x: 'twitter', xchat: 'twitter',
}

export interface ChannelStatus {
  label: string
  dot: 'success' | 'warning' | 'error' | 'accent' | 'neutral'
  token: 'green' | 'yellow' | 'red' | 'blue' | 'gray'
}

export function channelStatus(adapter: ChannelAdapterStatus): ChannelStatus {
  if (!adapter.enabled) return { label: 'Not set up', dot: 'neutral', token: 'gray' }
  if (adapter.state === 'failed') return { label: 'Not running', dot: 'error', token: 'red' }
  if (adapter.state === 'starting') return { label: 'Starting', dot: 'warning', token: 'yellow' }
  if (adapter.state === 'running') return { label: 'Running', dot: 'success', token: 'green' }
  return { label: 'Set up', dot: 'accent', token: 'blue' }
}

const WORDS: Record<string, string> = { id: 'ID', ids: 'IDs', url: 'URL', api: 'API', oauth: 'OAuth', jwt: 'JWT' }

/** "allowedUserIds" → "Allowed user IDs". */
export function fieldLabel(option: string): string {
  const words = option.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[ _]+/).map((word) => WORDS[word.toLowerCase()] ?? word.toLowerCase())
  const text = words.join(' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** The API's schema for Telegram says nothing about how it connects; the form adds that choice. */
export const TELEGRAM_MODES = [
  { value: 'auto', label: 'Automatic', description: 'Uses the webhook if one is set, else polling.' },
  { value: 'polling', label: 'Polling', description: 'Clears any configured webhook.' },
  { value: 'webhook', label: 'Webhook', description: 'Needs public HTTPS and a secret token.' },
]

/** The adapter options to save, from the form's text. Throws with words for the person on a missing or malformed value. */
export function channelOptions(
  schema: ChannelSetupSchema | undefined,
  values: Record<string, string>,
  mode: string,
  json: string,
): Record<string, unknown> {
  const extra: unknown = JSON.parse(json.trim() || '{}')
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) throw new Error('Enter the options as a JSON object.')
  if (!schema) return extra as Record<string, unknown>
  const required = [...schema.required, ...(schema.credential_modes.find((item) => item.label === mode)?.fields ?? [])]
  const missing = required.find((field) => !(values[field.key] ?? '').trim())
  if (missing) throw new Error(`Enter the ${fieldLabel(missing.option).replace(/^./, (c) => c.toLowerCase())}.`)
  const options: Record<string, unknown> = {}
  for (const field of [...required, ...schema.optional]) {
    const raw = (values[field.key] ?? '').trim()
    if (raw) options[field.option] = fieldValue(field, raw)
  }
  return { ...options, ...extra }
}

function fieldValue(field: ChannelSetupField, raw: string): unknown {
  if (field.value_type === 'boolean') return raw === 'true'
  if (field.value_type === 'number') return Number(raw)
  if (field.value_type === 'string[]') return raw.split(',').map((value) => value.trim()).filter(Boolean)
  return raw
}
