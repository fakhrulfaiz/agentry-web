'use client'

/** Beside an external agent's picture: the facts about the agent, or the chosen node, member or task. All of it is the author's own text and stays text. */
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CodeBlock } from '@astryxdesign/core/CodeBlock'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StackItem } from '@astryxdesign/core/Layout'
import { Text } from '@astryxdesign/core/Text'
import { colorVars, radiusVars, textSizeVars } from '@astryxdesign/core/theme/tokens.stylex'
import { VStack } from '@astryxdesign/core/VStack'
import { CheckCircleIcon, ExclamationTriangleIcon, XMarkIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import type { ReactNode } from 'react'
import { frameworkName, type AgentInside, type InsideTool } from '@/agents/external'
import type { Picture, PictureNode } from '@/agents/picture'
import type { Harness } from '@/coding/tools'
import { DefinitionRow } from '@/ui/shared/DefinitionRow'
import { KIND_WORDS } from './AgentPicture'

const styles = stylex.create({
  text: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: textSizeVars['--font-size-base'], lineHeight: 1.55, color: colorVars['--color-text-primary'] },
  quote: { padding: 12, borderRadius: radiusVars['--radius-element'], backgroundColor: colorVars['--color-background-muted'], maxBlockSize: 360, overflowY: 'auto' },
  tool: { paddingBlock: 10, borderBlockStartWidth: { default: 1, ':first-child': 0 }, borderBlockStartStyle: 'solid', borderBlockStartColor: colorVars['--color-border'] },
  tools: { margin: 0, padding: 0, listStyle: 'none' },
  title: { overflowWrap: 'anywhere', minInlineSize: 0 },
  mono: { fontFamily: 'var(--font-family-code)', fontSize: textSizeVars['--font-size-sm'], overflowWrap: 'anywhere' },
  names: { margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 },
  start: { alignItems: 'flex-start' },
})

export function Part({ title, children }: { title: string; children: ReactNode }) {
  return <VStack gap={2}><Heading level={4}>{title}</Heading>{children}</VStack>
}

/** The top of the details of a chosen node: its name, what it is, and Close. */
export function DetailsHead({ title, icon, closeLabel = 'Close details', onClose, children }: { title: string; icon?: ReactNode; closeLabel?: string; onClose(): void; children?: ReactNode }) {
  return (
    <HStack gap={2} vAlign="start">
      {icon}
      <StackItem size="fill">
        <VStack gap={1}>
          <Heading level={3} xstyle={styles.title}>{title}</Heading>
          {children !== undefined && <Text type="supporting" color="secondary">{children}</Text>}
        </VStack>
      </StackItem>
      <IconButton label={closeLabel} tooltip={closeLabel} size="sm" variant="ghost" icon={<Icon icon={XMarkIcon} size="sm" />} onClick={onClose} />
    </HStack>
  )
}

export const Words = ({ children, isQuote = false }: { children: string; isQuote?: boolean }) => <p {...stylex.props(styles.text, isQuote && styles.quote)} {...(isQuote && children.length > 700 ? { tabIndex: 0 } : {})}>{children}</p>
const Mono = ({ children }: { children: string }) => <span {...stylex.props(styles.mono)}>{children}</span>

function Tools({ tools }: { tools: readonly InsideTool[] }) {
  return (
    <ul {...stylex.props(styles.tools)}>
      {tools.map((tool, i) => (
        <li key={i} {...stylex.props(styles.tool)}>
          <VStack gap={1}>
            <Text weight="medium"><Mono>{tool.name}</Mono></Text>
            {tool.description !== '' && <Words>{tool.description}</Words>}
            {tool.args.map((arg, a) => (
              <Text key={a} type="supporting" color="secondary"><Mono>{`${arg.name}: ${arg.type}${arg.default === null ? '' : ` = ${arg.default}`}`}</Mono>{arg.description === '' ? '' : ` ${arg.description}`}</Text>
            ))}
          </VStack>
        </li>
      ))}
    </ul>
  )
}

export function AgentFacts({ entry, inside }: { entry: Harness | undefined; inside: AgentInside }) {
  const models = entry?.models ?? []
  return (
    <VStack gap={5}>
      {inside.warnings.map((warning, i) => <Banner key={i} status="warning" title={warning} />)}
      {inside.truncated === true && <Banner status="warning" title="Some of this agent is too large to show." />}
      <VStack gap={3}>
        {entry?.framework !== undefined && <DefinitionRow label="Framework">{frameworkName(entry.framework)}</DefinitionRow>}
        {inside.crew !== undefined && <DefinitionRow label="Process">{inside.crew.process}</DefinitionRow>}
        {entry?.default_model !== undefined && <DefinitionRow label="Model">{entry.default_model}</DefinitionRow>}
        {models.length > 0 && <DefinitionRow label="Models to choose from">{models.map((model) => model.label).join(', ')}</DefinitionRow>}
        {inside.entry !== undefined && <DefinitionRow label="Starts at"><Mono>{inside.entry}</Mono></DefinitionRow>}
      </VStack>
      {inside.env.length > 0 && (
        <Part title="Keys">
          <ul {...stylex.props(styles.names)}>
            {inside.env.map((key, i) => (
              <li key={i}>
                <HStack gap={2} vAlign="center">
                  <Icon icon={key.set ? CheckCircleIcon : ExclamationTriangleIcon} size="sm" color={key.set ? 'success' : 'warning'} />
                  <StackItem size="fill"><Mono>{key.name}</Mono></StackItem>
                  <Text type="supporting" color="secondary">{key.set ? 'Set' : 'Missing'}</Text>
                </HStack>
              </li>
            ))}
          </ul>
        </Part>
      )}
      {inside.packages !== null && inside.packages.length > 0 && (
        <Part title="Packages"><ul {...stylex.props(styles.names)}>{inside.packages.map((name, i) => <li key={i}><Mono>{name}</Mono></li>)}</ul></Part>
      )}
    </VStack>
  )
}

/** Buttons to other nodes of the picture. */
function Others({ items, onSelect }: { items: readonly PictureNode[]; onSelect(path: string): void }) {
  return <VStack gap={1} xstyle={styles.start}>{items.map((item) => <Button key={item.path} size="sm" variant="ghost" label={item.title.length > 60 ? `${item.title.slice(0, 59)}…` : item.title} onClick={() => onSelect(item.path)} />)}</VStack>
}

export function NodeDetails({ item, picture, onSelect }: { item: PictureNode; picture: Picture; onSelect(path: string | null): void }) {
  const { node, member, task } = item
  const tools = node?.tools ?? member?.tools ?? task?.tools ?? []
  const place = node?.file !== undefined ? `${node.file}${node.line === undefined ? '' : `:${String(node.line)}`}` : node?.from
  const at = (paths: readonly string[]) => paths.flatMap((path) => picture.nodes.find((other) => other.path === path) ?? [])
  const own = member === undefined ? [] : at(picture.lines.filter((line) => line.kind === 'link' && line.from === item.path).map((line) => line.to))
  const doer = task === undefined || task.agent === null ? [] : at([`member-${String(task.agent)}`])
  const uses = task?.context_named === true ? at(task.context.map((index) => `task-${String(index)}`)) : []
  const inner = node?.graph === undefined ? [] : at(node.graph.nodes.filter((one) => one.kind !== 'start' && one.kind !== 'end').map((one) => `${item.path}:${one.id}`))
  return (
    <VStack gap={5}>
      <DetailsHead title={item.title} onClose={() => onSelect(null)}>
        {KIND_WORDS[item.kind]}{item.asks ? ' · Asks a question' : ''}{place === undefined || place === '' ? '' : <>{' · '}<Mono>{place}</Mono></>}
      </DetailsHead>
      {member !== undefined && <>
        {member.goal !== '' && <Part title="Goal"><Words>{member.goal}</Words></Part>}
        {member.backstory !== '' && <Part title="Backstory"><Words>{member.backstory}</Words></Part>}
        {member.model !== '' && <DefinitionRow label="Model">{member.model}</DefinitionRow>}
        {own.length > 0 && <Part title="Tasks"><Others items={own} onSelect={onSelect} /></Part>}
      </>}
      {task !== undefined && <>
        {task.description !== '' && <Part title="Task"><Words>{task.description}</Words></Part>}
        {task.expected_output !== '' && <Part title="Expected output"><Words>{task.expected_output}</Words></Part>}
        {doer.length > 0 && <Part title="Member"><Others items={doer} onSelect={onSelect} /></Part>}
        {uses.length > 0 && <Part title="Uses the result of"><Others items={uses} onSelect={onSelect} /></Part>}
      </>}
      {(node?.prompts ?? []).map((prompt, i) => <Part key={i} title={prompt.name === '' ? 'Prompt' : `Prompt: ${prompt.name}`}><Words isQuote>{prompt.text}</Words></Part>)}
      {tools.length > 0 && <Part title="Tools"><Tools tools={tools} /></Part>}
      {inner.length > 0 && <Part title="Inside"><Others items={inner} onSelect={onSelect} /></Part>}
      {node?.source !== undefined && node.source !== '' && <Part title="Code"><CodeBlock code={node.source.replace(/\n+$/u, '')} language="python" hasLineNumbers startLineNumber={node.line ?? 1} hasCopyButton hasLanguageLabel={false} size="sm" width="100%" /></Part>}
    </VStack>
  )
}
