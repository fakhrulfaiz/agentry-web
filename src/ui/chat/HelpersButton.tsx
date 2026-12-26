'use client'

/** Composer button that opens the side panel's Tasks tab in Flow view; shown once the chat has a helper (subagent), with a dot (green running, amber needs you) and the running count. */
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Button } from '@astryxdesign/core/Button'
import { useMediaQuery } from '@astryxdesign/core/hooks'
import { usePanelConversation } from '@/chat/panel-data'
import { setTasksView } from '@/chat/tasks-view'
import { usePreviewPanel } from '@/preview/store'
import { WorkflowIcon } from '@/ui/icons/WorkflowIcon'

export function HelpersButton() {
  const { tasks } = usePanelConversation()
  const { actions } = usePreviewPanel()
  // A phone's composer has room for the number only; the dot's colour says which.
  const isPhone = useMediaQuery('(max-width: 640px)')
  if (tasks.length === 0) return null
  const running = tasks.filter((t) => t.status === 'running').length
  const needs = tasks.filter((t) => t.waiting > 0).length
  const label = needs > 0 ? `Helpers: ${needs} need${needs === 1 ? 's' : ''} you` : running > 0 ? `Helpers: ${running} running` : 'Helpers'
  const open = () => {
    setTasksView('flow')
    actions.openView('tasks', 'Tasks')
  }
  // Idle: just the icon. Active: one pill with the icon, the state in words and its dot side by side (no overlap).
  if (needs === 0 && running === 0) {
    return <IconButton label={label} tooltip="Helpers" variant="ghost" size="sm" icon={<Icon icon={WorkflowIcon} size="sm" />} onClick={open} />
  }
  return (
    <Button
      label={isPhone ? String(needs > 0 ? needs : running) : needs > 0 ? `${needs} need${needs === 1 ? 's' : ''} you` : `${running} running`}
      aria-label={label}
      tooltip="Helpers"
      variant="ghost"
      size="sm"
      icon={isPhone ? undefined : <Icon icon={WorkflowIcon} size="sm" />}
      endContent={
        <span data-testid="helpers-dot" data-state={needs > 0 ? 'needs' : 'running'}>
          <StatusDot variant={needs > 0 ? 'warning' : 'success'} label={needs > 0 ? 'Needs you' : 'Running'} isPulsing={needs === 0} />
        </span>
      }
      onClick={open}
    />
  )
}
