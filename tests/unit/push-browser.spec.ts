import { describe, expect, it } from 'vitest'
import { deviceName } from '@/push/browser'

describe('deviceName', () => {
  it('names the browser for the list of devices', () => {
    expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 19_2 like Mac OS X) Version/19.2 Mobile/15E148 Safari/604.1', 5)).toBe('iPhone')
    expect(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/19.2 Safari/605.1.15', 5)).toBe('iPad')
    expect(deviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36 Edg/140.0', 0)).toBe('Edge on Windows')
    expect(deviceName('Mozilla/5.0 (Linux; Android 16) Chrome/140.0 Mobile Safari/537.36', 5)).toBe('Chrome on Android')
  })
})
