/** External agents (they run outside Agentry): the list's entries, and what one is made of, for the Agents page. */
import { request } from '@/api/client'
import type { Harness } from '@/coding/tools'

export interface InsideTool {
  name: string
  description: string
  args: { name: string; type: string; description: string; default: string | null }[]
}

export interface InsideNode {
  id: string
  /** `start`, `end`, `function`, `tools`, `graph`, `chain`; any other word is a step. */
  kind: string
  file?: string
  line?: number
  source?: string
  from?: string
  /** It can stop to ask the person something. */
  asks?: boolean
  prompts?: { name: string; text: string }[]
  tools?: InsideTool[]
  graph?: InsideGraph
}

export interface InsideGraph {
  nodes: InsideNode[]
  edges: { from: string; to: string; conditional: boolean; label: string }[]
}

export interface InsideMember { role: string; goal: string; backstory: string; model: string; tools: InsideTool[] }

export interface InsideTask {
  name: string
  description: string
  expected_output: string
  /** Index in `members`. */
  agent: number | null
  /** Indexes in `tasks`. */
  context: number[]
  /** The author chose the context; otherwise it is every task before. */
  context_named: boolean
  tools: InsideTool[]
}

export interface InsideCrew { process: string; members: InsideMember[]; tasks: InsideTask[] }

/** Every text here was written by whoever made the agent: show it as text, never as HTML or Markdown. */
export interface AgentInside {
  id: string
  ok: boolean
  problem?: string
  where?: { file: string; line: number | null }
  entry?: string
  packages: string[] | null
  env: { name: string; set: boolean }[]
  warnings: string[]
  graph?: InsideGraph
  crew?: InsideCrew
  page?: { url: string; local: boolean }
  truncated?: boolean
}

/** @param id - its `runs_on` value, `<provider>/<id>`. */
export async function insideOf(id: string, refresh = false): Promise<AgentInside> {
  const [provider = '', ...rest] = id.split('/')
  return await request<AgentInside>('GET', `/api/agentry/agents/external/${encodeURIComponent(provider)}/${encodeURIComponent(rest.join('/'))}/inside${refresh ? '?refresh=1' : ''}`)
}

export const externalAgents = (harnesses: readonly Harness[]): Harness[] => harnesses.filter((entry) => entry.kind === 'agent')

const FRAMEWORKS: Record<string, string> = { langgraph: 'LangGraph', crewai: 'CrewAI', python: 'Python', acp: 'Coding agent' }
const LOGOS = new Set(['langgraph', 'crewai'])

/** What an agent is written with, in words. */
export const frameworkName = (framework: string): string => FRAMEWORKS[framework] ?? framework

/** The slug of the framework's logo, when Agentry has one. */
export const frameworkLogo = (framework: string | undefined): string | undefined => (framework !== undefined && LOGOS.has(framework) ? framework : undefined)

export const externalHref = (id: string): string => `/agents?external=${encodeURIComponent(id)}`

/** The address of the page to change the agent on, when this browser can open it: one on the agents' own computer only opens there. */
export function editPage(page: AgentInside['page'], hostname: string): string | undefined {
  if (page === undefined || !/^https?:\/\//iu.test(page.url)) return undefined
  return !page.local || hostname === 'localhost' || hostname === '[::1]' || /^127(\.\d+){3}$/u.test(hostname) ? page.url : undefined
}
