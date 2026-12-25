/** A reply as sentences to read aloud: no code, tables, pictures or addresses. */
import { plainText } from '@/chat/plain-text'

/** Long sentences are cut: some browsers stop reading a long one halfway. */
const LONGEST = 220

export function speechText(markdown: string): string[] {
  const words = markdown
    .replace(/^[ \t]*(```|~~~)[^\n]*\n[\s\S]*?(?:^[ \t]*\1[ \t]*$|$(?![\s\S]))/gm, '\n')
    .replace(/^[ \t]*\|.*$/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<?\bhttps?:\/\/[^\s>)]+>?/g, 'link')
    .replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gm, '')
  return words.split(/\n+/).map(plainText).filter((line) => /[\p{L}\p{N}]/u.test(line)).flatMap((line) => line.split(/(?<=[.!?])\s+/)).flatMap(shorter)
}

function shorter(sentence: string): string[] {
  const parts: string[] = []
  let rest = sentence
  while (rest.length > LONGEST) {
    const comma = rest.lastIndexOf(', ', LONGEST)
    const at = comma > 60 ? comma + 1 : rest.lastIndexOf(' ', LONGEST)
    if (at <= 0) break
    parts.push(rest.slice(0, at).trim())
    rest = rest.slice(at).trim()
  }
  return [...parts, rest].filter((part) => part !== '')
}
