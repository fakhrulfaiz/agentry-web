/** The small icon for a kind of step (`toolWords().kind`), for bars and sentences; none for a kind without one. */
import {
  BookOpenIcon, ChatBubbleBottomCenterTextIcon, CodeBracketIcon, CommandLineIcon, ComputerDesktopIcon, DocumentMagnifyingGlassIcon, DocumentTextIcon, GlobeAltIcon, ListBulletIcon,
  MagnifyingGlassIcon, PaperClipIcon, PencilSquareIcon, UserGroupIcon, WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline'
import type { ComponentType, SVGProps } from 'react'

const ICONS: Record<string, ComponentType<SVGProps<SVGSVGElement>>> = {
  search: MagnifyingGlassIcon, page: GlobeAltIcon, browser: GlobeAltIcon, read: DocumentTextIcon, edit: PencilSquareIcon, command: CommandLineIcon, code: CodeBracketIcon, find: DocumentMagnifyingGlassIcon,
  skill: BookOpenIcon, present: PaperClipIcon, plan: ListBulletIcon, screen: ComputerDesktopIcon, write: ChatBubbleBottomCenterTextIcon, team: UserGroupIcon,
}

export function StepIcon({ kind, size = 14 }: { kind: string | undefined; size?: number }) {
  const Icon = kind === undefined ? undefined : (ICONS[kind] ?? (kind.startsWith('tool:') ? WrenchScrewdriverIcon : undefined))
  return Icon === undefined ? null : <Icon aria-hidden width={size} height={size} strokeWidth={2} />
}
