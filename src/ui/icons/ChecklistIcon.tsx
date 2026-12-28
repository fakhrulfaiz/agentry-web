import type { SVGProps } from 'react'

/** Lines with a tick: the icon for the panel about a chat, where its to-do list is. */
export function ChecklistIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" aria-hidden="true" {...props}>
      <path strokeLinecap="round" strokeLinejoin="round" d="m3.5 6.5 1.75 1.75L8.5 5M3.5 16.5l1.75 1.75L8.5 15M12.5 7h8M12.5 17h8" />
    </svg>
  )
}
