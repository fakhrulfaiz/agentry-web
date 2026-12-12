import type { SVGProps } from 'react'

/** A friendly robot head: the icon for Bot mode. */
export function BotIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" aria-hidden="true" {...props}>
      <rect x="4" y="8" width="16" height="12" rx="3" strokeLinecap="round" strokeLinejoin="round" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8V4.5M2 13v2M22 13v2M9 13v1.5M15 13v1.5" />
      <circle cx="12" cy="3.75" r=".75" />
    </svg>
  )
}
