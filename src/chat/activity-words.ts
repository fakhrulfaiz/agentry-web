/**
 * What a working assistant is doing, in plain words for people who never see tool names:
 * "Thinking…", "Using the screen…", "Searching the web…". Used where the steps themselves are hidden.
 */
import type { MessageView } from './reducer'

const RULES: Array<[RegExp, string]> = [
  [/^agentry_(workflows|kanban|bots)$/, 'Setting things up'],
  [/ask_user|user_question/, 'Waiting for your answer'],
  [/screenshot|screen_capture|take_screenshot|snapshot/, 'Looking at the screen'],
  [/^cua_|computer|click|keypress|press_key|scroll|hover|(^|_)type($|_)|drag/, 'Using the screen'],
  [/web_search|search_web/, 'Searching the web'],
  [/web_fetch|fetch_url|read_page|fetch/, 'Reading a page'],
  [/navigate|open_url|browser/, 'Opening a page'],
  [/bash|shell|terminal|exec|command/, 'Running a command'],
  [/edit|apply_patch|replace/, 'Editing a file'],
  [/write|create_file/, 'Writing a file'],
  [/read|view|open_file/, 'Reading a file'],
  [/grep|glob|find|search|list/, 'Searching'],
  [/memory|remember|recall/, 'Checking its notes'],
  [/delegate|relay|handoff|ask_bot/, 'Handing off a task'],
  [/publish/, 'Publishing'],
  [/show_app|canvas|slides/, 'Building it'],
]

/** Plain words for one tool name; "Working" when nothing fits. */
export function toolWords(name: string): string {
  const lower = name.toLowerCase()
  return RULES.find(([pattern]) => pattern.test(lower))?.[1] ?? 'Working'
}

/** The working row's words for the newest item of a turn. */
export function activityWords(view: MessageView | undefined): string {
  if (view?.kind === 'tool') return `${toolWords(view.name)}…`
  if (view?.kind === 'subagent') return 'Handing off a task…'
  if (view?.kind === 'assistant') return 'Writing a reply…'
  return 'Thinking…'
}
