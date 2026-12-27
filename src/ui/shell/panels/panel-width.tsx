'use client'

/** One width for every panel beside the rail: drag its edge (or use the arrow keys on it); remembered in this browser. */
import { useResizable, type ResizableRegion } from '@astryxdesign/core/Resizable'
import { createContext, useContext, type ReactNode } from 'react'

export const PANEL_MIN = 260
export const PANEL_MAX = 340

const PanelWidthContext = createContext<ResizableRegion | null>(null)

export function PanelWidthProvider({ children }: { children: ReactNode }) {
  const region = useResizable({ defaultSize: PANEL_MIN, minSize: PANEL_MIN, maxSize: PANEL_MAX, autoSaveId: 'agentry-side-panel' })
  return <PanelWidthContext.Provider value={region}>{children}</PanelWidthContext.Provider>
}

/** What a panel gives its `SideNav`; nothing in the drawer of a narrow window, or while it is folded to icons. */
export function usePanelWidth(folded: boolean): { resizable?: ResizableRegion } {
  const region = useContext(PanelWidthContext)
  return region === null || folded ? {} : { resizable: region }
}
