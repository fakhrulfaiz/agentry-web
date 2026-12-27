/**
 * A tool call in plain words, made from its name and arguments: what a bar says ("Read 12 pages") and what a sentence says
 * ("read", "is reading", "example.com"). Only what the call itself tells; nothing is guessed.
 */
import { browserToolTitle, shortUrl } from './browser-tools'
import { computerToolTitle } from './computer-tools'
import { familyToolTitle } from './family-tools'
import { screenToolTitle, shownToolName } from './screen-tools'

export interface ToolWords {
  /** Calls of the same kind after each other are one bar. */
  kind: string
  bar(count: number): string
  did: string
  doing: string
  /** What it worked on: a file, an address, a command. */
  chip?: string
}

type Args = Record<string, unknown>

const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined)

function argsOf(raw: unknown): Args {
  let value = raw
  if (typeof raw === 'string') {
    try { value = JSON.parse(raw) } catch { return {} }
  }
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Args) : {}
}

const many = (one: string, more: (n: number) => string) => (n: number) => (n === 1 ? one : more(n))
const fileOf = (a: Args) => (text(a['file_path']) ?? text(a['path']) ?? text(a['notebook_path']) ?? text(a['file']))?.split('/').filter(Boolean).at(-1)
const listed = (value: unknown, between = ', ') => (Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string').join(between) : undefined)
const words = (kind: string, bar: ToolWords['bar'], did: string, doing: string, chip?: string): ToolWords => ({ kind, bar, did, doing, ...(chip ? { chip: chip.replace(/\s+/g, ' ') } : {}) })

/** Tools that only wait for or look at other agents: no work of their own. */
const WAITS: ReadonlySet<string> = new Set(['wait', 'wait_agent', 'list_agents', 'list_subagent_models'])

export function isWaiting(name: string): boolean {
  return WAITS.has(shownToolName(name))
}

export function toolWords(name: string, rawArgs: unknown): ToolWords {
  const a = argsOf(rawArgs)
  switch (shownToolName(name).toLowerCase()) {
    case 'web_search': case 'websearch':
      return words('search', () => 'Search the web', 'searched the web for', 'is searching the web for', text(a['query']) ?? text(listed(a['queries'])))
    case 'web_fetch': case 'webfetch': {
      const url = text(a['url'])
      return words('page', many('Read a page', (n) => `Read ${n} pages`), 'read', 'is reading', url === undefined ? undefined : shortUrl(url))
    }
    case 'read': case 'read_file': case 'read_image':
      return words('read', many('Read a file', (n) => `Read ${n} files`), 'read', 'is reading', fileOf(a) ?? 'a file')
    case 'write': case 'edit': case 'multi_edit': case 'multiedit': case 'notebookedit': case 'apply_patch':
      return words('edit', many('Edit a file', (n) => `Edit ${n} files`), 'changed', 'is changing', fileOf(a) ?? 'a file')
    case 'command': case 'bash': case 'shell': case 'sandbox_exec':
      return words('command', many('Run a command', (n) => `Run ${n} commands`), 'ran', 'is running', text(a['command']) ?? text(listed(a['command'], ' ')) ?? 'a command')
    case 'run_code':
      return words('code', () => 'Run code', 'ran', 'is running', 'code')
    case 'grep': case 'glob': case 'ls':
      return words('find', () => 'Search files', 'searched files for', 'is searching files for', text(a['pattern']) ?? fileOf(a))
    case 'skill':
      return words('skill', () => 'Load a skill', 'loaded the skill', 'is loading the skill', text(a['name']) ?? text(a['skill']))
    case 'present':
      return words('present', () => 'Hand over files', 'handed over', 'is handing over', fileOf(a) ?? 'files')
    case 'todo_write': case 'todowrite': case 'taskcreate': case 'taskupdate':
      return words('plan', () => 'Plan', 'updated its plan', 'is updating its plan')
  }
  const browser = browserToolTitle(name, rawArgs)
  if (browser !== null) return words('browser', () => 'Use the browser', 'used the browser:', 'is using the browser:', browser)
  const screen = screenToolTitle(name, rawArgs) ?? computerToolTitle(name, undefined, rawArgs)
  if (screen !== null) return words('screen', () => 'Use a computer', 'used a computer:', 'is using a computer:', screen)
  const shown = familyToolTitle(name, rawArgs) ?? shownToolName(name)
  return words(`tool:${name}`, (n) => (n === 1 ? shown : `${shown} ×${n}`), 'used', 'is using', shown)
}
