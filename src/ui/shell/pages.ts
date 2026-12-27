/** The pages beside the chats and beside the bots: the rail shows them, and the Ctrl+K menu finds them. */
import { BookOpenIcon, BuildingOffice2Icon, ClockIcon, GlobeAltIcon, PuzzlePieceIcon, RectangleStackIcon, ServerStackIcon, UserGroupIcon, ViewColumnsIcon } from '@heroicons/react/24/outline'
import type { ComponentType, SVGProps } from 'react'
import { WorkflowIcon } from '@/ui/icons/WorkflowIcon'

export interface AppPage {
  id: string
  label: string
  href: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
}

export const CHAT_PAGES: readonly AppPage[] = [
  { id: 'agents', label: 'Agents', href: '/agents', icon: UserGroupIcon },
  { id: 'kanban', label: 'Kanban', href: '/kanban', icon: ViewColumnsIcon },
  { id: 'workflows', label: 'Workflows', href: '/workflows', icon: WorkflowIcon },
  { id: 'scheduled', label: 'Scheduled', href: '/scheduled', icon: ClockIcon },
  { id: 'artifacts', label: 'Artifacts', href: '/artifacts', icon: RectangleStackIcon },
  { id: 'published', label: 'Published', href: '/published', icon: GlobeAltIcon },
  { id: 'plugins', label: 'Plugins', href: '/plugins', icon: PuzzlePieceIcon },
  { id: 'sandboxes', label: 'Sandboxes', href: '/sandboxes', icon: ServerStackIcon },
  { id: 'memory', label: 'Memory', href: '/memory', icon: BookOpenIcon },
]

export const BOT_PAGES: readonly AppPage[] = [
  { id: 'office', label: 'Office', href: '/bots/office', icon: BuildingOffice2Icon },
  { id: 'kanban', label: 'Kanban', href: '/bots/kanban', icon: ViewColumnsIcon },
  { id: 'routines', label: 'Routines', href: '/bots/scheduled', icon: ClockIcon },
  { id: 'files', label: 'Files', href: '/bots/files', icon: RectangleStackIcon },
  { id: 'published', label: 'Published', href: '/bots/published', icon: GlobeAltIcon },
  { id: 'apps', label: 'Apps', href: '/bots/apps', icon: PuzzlePieceIcon },
  { id: 'computers', label: 'Sandboxes & computers', href: '/bots/computers', icon: ServerStackIcon },
  { id: 'memory', label: 'Memory', href: '/bots/memory', icon: BookOpenIcon },
]
