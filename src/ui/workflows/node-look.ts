/** How each kind of step and each run state looks, shared by the canvas, inspector and runs. */
import { ClockIcon, CubeTransparentIcon, WrenchScrewdriverIcon, ListBulletIcon, PuzzlePieceIcon, QueueListIcon, BellIcon, BoltIcon, ChatBubbleBottomCenterTextIcon, CodeBracketIcon, CpuChipIcon, DocumentTextIcon, GlobeAltIcon, HandRaisedIcon, ArrowsRightLeftIcon, UserCircleIcon } from '@heroicons/react/24/outline'
import type { ComponentType, SVGProps } from 'react'
import type { OAIAgent, WorkflowNode, WorkflowNodeKind, WorkflowStepStatus } from '@/api/types'
import { nodeMode, OPERATORS, wayTitle } from '@/workflows/graph'
import { readable } from '@/workflows/template'
import type { HueName } from '@/ui/brand/palette'

export const NODE_ICON: Record<WorkflowNodeKind, ComponentType<SVGProps<SVGSVGElement>>> = {
  trigger: BoltIcon, prompt: ChatBubbleBottomCenterTextIcon, agent: UserCircleIcon, llm: CpuChipIcon, code: CodeBracketIcon, http: GlobeAltIcon, condition: ArrowsRightLeftIcon,
  set: ListBulletIcon, app: PuzzlePieceIcon, addon: CubeTransparentIcon, tool: WrenchScrewdriverIcon, switch: QueueListIcon, wait: ClockIcon,
  approval: HandRaisedIcon, output: BellIcon, text: DocumentTextIcon, note: DocumentTextIcon, shape: DocumentTextIcon,
}

/** A colour per family, so a large workflow reads at a glance: what starts it, AI, apps and the web, the way it goes, and plain data. */
export const NODE_HUE: Record<WorkflowNodeKind, HueName> = {
  trigger: 'violet', prompt: 'violet', agent: 'blue', llm: 'blue', app: 'teal', addon: 'teal', tool: 'teal', http: 'teal', output: 'teal',
  condition: 'orange', switch: 'orange', wait: 'orange', approval: 'pink', code: 'slate', set: 'slate', text: 'slate', note: 'slate', shape: 'slate',
}

export const STATUS: Record<WorkflowStepStatus | 'stopping', { variant: 'success' | 'warning' | 'error' | 'accent' | 'neutral'; words: string }> = {
  running: { variant: 'accent', words: 'Running' }, approval: { variant: 'warning', words: 'Needs you' }, done: { variant: 'success', words: 'Done' },
  failed: { variant: 'error', words: 'Failed' }, stopped: { variant: 'neutral', words: 'Stopped' }, stopping: { variant: 'neutral', words: 'Stopping' },
  skipped: { variant: 'neutral', words: 'Skipped' },
}

export const DEFAULT_AGENT = 'agentry'
export const agentName = (agents: readonly OAIAgent[], id: unknown): string =>
  agents.find((agent) => agent.id === id)?.name ?? (id === DEFAULT_AGENT ? 'Agentry' : 'Missing agent')

/** The branches a finished step took, in words (`a, b`), or an empty string. */
export const tookWords = (step: { branch: string | null; branches?: string[] }, node?: WorkflowNode): string =>
  (step.branches?.length ? step.branches : step.branch ? [step.branch] : []).map((way) => (node === undefined ? way : wayTitle(node, way))).join(', ')

/** The one or two lines a card shows under its name. */
export function summary(node: WorkflowNode, agents: readonly OAIAgent[]): string {
  const text = (name: string) => readable(String(node.fields[name] ?? ''))
  if (node.kind === 'trigger') {
    if (node.fields.triggerType === 'webhook') return 'When its address is called'
    if (node.fields.triggerType === 'message') return `A message starting “${text('match')}”`
    if (node.fields.triggerType === 'workflow') return node.fields.on === 'failed' ? 'When a workflow fails' : node.fields.on === 'any' ? 'When a workflow finishes or fails' : 'When a workflow finishes'
    const s = node.schedule
    if (node.fields.triggerType !== 'schedule' || !s) return 'When you press Run'
    if (s.kind === 'every') return `Every ${s.minutes} min`
    if (s.kind === 'daily') return `Daily at ${String(s.hour).padStart(2, '0')}:${String(s.minute).padStart(2, '0')}`
    return `Once, ${new Date(s.at * 1000).toLocaleString()}`
  }
  if (node.kind === 'agent') return [agentName(agents, node.fields.agentId), text('prompt')].filter(Boolean).join(': ')
  if (node.kind === 'llm') {
    const mode = nodeMode(node)
    const kept = mode === 'decide' ? 'Decide' : mode === 'structured' ? 'Structured' : ''
    return [kept, text('prompt')].filter(Boolean).join(': ')
  }
  if (node.kind === 'code') return text('language') === 'javascript' ? 'JavaScript' : 'Python'
  if (node.kind === 'http') return `${text('method')} ${text('url')}`
  if (node.kind === 'condition') {
    const label = OPERATORS.find((o) => o.value === node.fields.operator)?.label ?? ''
    return ['empty', 'not_empty'].includes(text('operator')) ? `Input ${label}` : `Input ${label} “${text('value')}”`
  }
  if (node.kind === 'approval') return text('message')
  if (node.kind === 'set') return text('values')
  if (node.kind === 'app') return text('tool') || 'Choose an action'
  if (node.kind === 'addon') return text('addonName') || text('node')
  if (node.kind === 'tool') return text('tool') || 'Choose a tool'
  if (node.kind === 'switch') return text('value') || 'On the input'
  if (node.kind === 'wait') return `${text('seconds')} s`
  if (node.kind === 'output') return text('title') || text('message')
  return text('text')
}
