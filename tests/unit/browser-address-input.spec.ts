import { describe, expect, it } from 'vitest'
import { addressFromInput, SEARCH_URL } from '@/ui/preview/browser-address'

describe('what the address bar opens', () => {
  it('keeps a web address, adds https to a bare host and http to a local one', () => {
    expect(addressFromInput('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(addressFromInput('news.ycombinator.com')).toBe('https://news.ycombinator.com/')
    expect(addressFromInput('docs.example.co.uk/path')).toBe('https://docs.example.co.uk/path')
    expect(addressFromInput('localhost:3000')).toBe('http://localhost:3000/')
    expect(addressFromInput('192.168.1.4:8080/x')).toBe('http://192.168.1.4:8080/x')
  })

  it('searches for words and refuses other schemes', () => {
    expect(addressFromInput('best ramen near me')).toBe(`${SEARCH_URL}best%20ramen%20near%20me`)
    expect(addressFromInput('agentry')).toBe(`${SEARCH_URL}agentry`)
    expect(addressFromInput('file:///etc/passwd')).toBeNull()
    expect(addressFromInput('javascript://x')).toBeNull()
    expect(addressFromInput('   ')).toBeNull()
  })
})
