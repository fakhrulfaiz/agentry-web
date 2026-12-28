import type { SVGProps } from 'react'

/** Steps one after another along the time: the icon for a chat's trajectory. */
export function TrajectoryIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.75} stroke="currentColor" aria-hidden="true" {...props}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 6h7M8 12h8M13.5 18h7" />
    </svg>
  )
}
