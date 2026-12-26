'use client'

/**
 * The graph on the vendored xyflow engine (see `canvas/NOTICE.md`). The workflow graph is the truth:
 * the engine keeps only positions while dragging, and every change goes back through `onChange`.
 */
import { IconButton } from '@astryxdesign/core/IconButton'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { ArrowsPointingInIcon, MinusIcon, PlusIcon } from '@heroicons/react/24/outline'
import { useEffect, useMemo, useRef } from 'react'
import type { OAIAgent, WorkflowGraph, WorkflowRun, WorkflowStep } from '@/api/types'
import { Background, Panel, ReactFlow, useEdgesState, useNodesState, useReactFlow, type Edge, type ReactFlowInstance } from '@/ui/workflows/canvas/react'
import { canConnect, connect, duplicate, remove, wayTitle, type Branch } from '@/workflows/graph'
import { canvasRun } from '@/workflows/canvas-run'
import { summary } from '@/ui/workflows/node-look'
import { CardActions, NODE_WIDTH, WorkflowNodeCard, type StepNode } from '@/ui/workflows/WorkflowNodeCard'
import '@/ui/workflows/canvas/canvas.css'

const nodeTypes = { step: WorkflowNodeCard }

function ZoomButtons() {
  const flow = useReactFlow()
  return (
    <Panel position="bottom-left">
      <HStack gap={1}>
        <IconButton label="Zoom out" tooltip="Zoom out" size="sm" variant="secondary" icon={<Icon icon={MinusIcon} size="sm" />} onClick={() => void flow.zoomOut()} />
        <IconButton label="Zoom in" tooltip="Zoom in" size="sm" variant="secondary" icon={<Icon icon={PlusIcon} size="sm" />} onClick={() => void flow.zoomIn()} />
        <IconButton label="Fit to view" tooltip="Fit to view" size="sm" variant="secondary" icon={<Icon icon={ArrowsPointingInIcon} size="sm" />} onClick={() => void flow.fitView({ maxZoom: 1 })} />
      </HStack>
    </Panel>
  )
}

const CLICK_SLACK = 5

const fade = { transition: 'stroke 200ms, opacity 200ms' }
/** A line by what the run did with it. */
const EDGE_LOOK = {
  plain: fade,
  passing: { ...fade, stroke: 'var(--color-accent)', strokeWidth: 2 },
  passed: { ...fade, stroke: 'var(--color-accent)', strokeWidth: 2 },
  unused: { ...fade, opacity: 0.35 },
} as const

export function WorkflowCanvas({ graph, agents, steps, run, focus, clearKey, onChange, onSelect, onOpen, onDecide, isLocked }: {
  graph: WorkflowGraph
  agents: readonly OAIAgent[]
  /** Each step of the newest run, by node id. */
  steps: ReadonlyMap<string, WorkflowStep>
  /** That run while it is being looked at: the canvas then shows what it did. */
  run: WorkflowRun | null
  /** The view moves to this step; a new object moves it again. */
  focus: { nodeId: string } | null
  onDecide(step: WorkflowStep, approved: boolean): void
  /** Changing it clears the selection. */
  clearKey: number
  onChange(graph: WorkflowGraph): void
  onSelect(nodeId: string | null): void
  /** A step’s dialog is over the canvas, so the delete keys do nothing. */
  isLocked: boolean
  /** A step was clicked. */
  onOpen(nodeId: string): void
}) {
  const shown = useMemo(() => (run === null ? null : canvasRun(graph, run, steps)), [graph, run, steps])
  const place = (node: WorkflowGraph['nodes'][number]): StepNode => ({
    id: node.id,
    type: 'step',
    position: node.at,
    data: { node, line: summary(node, agents), step: steps.get(node.id), isWatched: shown !== null, isUnused: shown?.unused.has(node.id) === true },
  })
  // The steps are there from the first render, so the view can fit them all.
  const [nodes, setNodes, onNodesChange] = useNodesState<StepNode>(graph.nodes.map(place))
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])

  // Keeps what the engine measured and selected while taking everything else from the graph.
  useEffect(() => {
    setNodes((before) => graph.nodes.map((node) => ({ ...before.find((item) => item.id === node.id), ...place(node) })))
    const byId = new Map(graph.nodes.map((node) => [node.id, node]))
    setEdges((before) => graph.edges.map((edge) => ({
      ...before.find((item) => item.id === edge.id),
      id: edge.id,
      source: edge.from,
      target: edge.to,
      sourceHandle: edge.branch ?? null,
      type: 'smoothstep',
      label: edge.branch === 'yes' ? 'Yes' : edge.branch === 'no' ? 'No' : edge.branch === 'error' ? 'On failure' : edge.branch === undefined ? undefined : wayTitle(byId.get(edge.from)!, edge.branch),
      animated: shown?.edges.get(edge.id) === 'passing',
      style: EDGE_LOOK[shown?.edges.get(edge.id) ?? 'plain'],
    })))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph, agents, steps, shown, setNodes, setEdges])

  const flow = useRef<ReactFlowInstance<StepNode, Edge> | null>(null)
  useEffect(() => {
    const node = focus === null ? undefined : flow.current?.getNode(focus.nodeId)
    if (!node || !flow.current) return
    setNodes((before) => before.map((one) => (one.selected === (one.id === node.id) ? one : { ...one, selected: one.id === node.id })))
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    void flow.current.setCenter(node.position.x + NODE_WIDTH / 2, node.position.y + (node.measured?.height ?? 60) / 2, { zoom: Math.max(flow.current.getZoom(), 0.75), duration: isStill ? 0 : 350 })
  }, [focus, setNodes])

  useEffect(() => {
    setNodes((before) => before.map((node) => node.selected ? { ...node, selected: false } : node))
  }, [clearKey, setNodes])

  const proOptions = useMemo(() => ({ hideAttribution: true }), [])

  const actions = useMemo(() => ({
    duplicate: (id: string) => onChange(duplicate(graph, id).graph),
    remove: (id: string) => onChange(remove(graph, [id], [])),
    decide: onDecide,
  }), [graph, onChange, onDecide])

  return (
    <CardActions.Provider value={actions}>
      <ReactFlow
      onInit={(instance) => { flow.current = instance }}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      isValidConnection={(c) => canConnect(graph, c.source, c.target, (c.sourceHandle ?? undefined) as Branch | undefined)}
      onConnect={(c) => onChange(connect(graph, c.source, c.target, (c.sourceHandle ?? undefined) as Branch | undefined))}
      onNodeDragStop={(_event, _node, moved) => {
        const at = new Map(moved.map((node) => [node.id, { x: Math.round(node.position.x), y: Math.round(node.position.y) }]))
        onChange({ ...graph, nodes: graph.nodes.map((node) => ({ ...node, at: at.get(node.id) ?? node.at })) })
      }}
      onDelete={({ nodes: gone, edges: cut }) => onChange(remove(graph, gone.map((n) => n.id), cut.map((e) => e.id)))}
      // A click opens; with Shift or Ctrl it only selects. Dragging moves.
      // A hand moves a little while clicking: under this many pixels it is still a click, not a drag.
      nodeClickDistance={CLICK_SLACK}
      nodeDragThreshold={CLICK_SLACK}
      onNodeClick={(event, node) => { if (!event.shiftKey && !event.ctrlKey && !event.metaKey) onOpen(node.id) }}
      zoomOnDoubleClick={false}
      onSelectionChange={({ nodes: chosen }) => onSelect(chosen.length === 1 ? chosen[0]!.id : null)}
      deleteKeyCode={isLocked ? null : ['Backspace', 'Delete']}
      proOptions={proOptions}
      minZoom={0.25}
      maxZoom={1.5}
      fitView
      fitViewOptions={{ maxZoom: 1 }}
    >
      <Background gap={20} />
      <ZoomButtons />
    </ReactFlow>
    </CardActions.Provider>
  )
}
