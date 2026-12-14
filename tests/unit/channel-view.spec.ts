import { describe, expect, it } from 'vitest'
import type { ChannelSetupSchema } from '@/api/types'
import { channelOptions } from '@/ui/settings/channels/channel-view'

const field = (key: string, option: string, value_type: 'string' | 'string[]' = 'string') => ({ key, option, description: '', secret: false, value_type })
const schema: ChannelSetupSchema = { required: [field('BOT_TOKEN', 'botToken')], credential_modes: [], optional: [field('IDS', 'allowedUserIds', 'string[]')], config: [] }

describe('channelOptions', () => {
  it('builds the adapter options and asks for what is missing', () => {
    expect(channelOptions(schema, { BOT_TOKEN: ' t ', IDS: '1, 2' }, '', '')).toEqual({ botToken: 't', allowedUserIds: ['1', '2'] })
    expect(() => channelOptions(schema, {}, '', '')).toThrow('Enter the bot token.')
  })
})
