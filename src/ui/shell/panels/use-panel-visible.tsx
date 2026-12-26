'use client'

import { createContext, useContext, type ReactNode } from 'react'

const PanelVisibleContext = createContext(false)

/** The shell says whether the section panel is showing beside the page (a wide screen, a page that gets one). */
export function PanelVisibleProvider({ visible, children }: { visible: boolean; children: ReactNode }) {
  return <PanelVisibleContext.Provider value={visible}>{children}</PanelVisibleContext.Provider>
}

/**
 * True when this page has its section panel beside it. A page then leaves out the tabs or chips the panel already lists, and
 * brings them back on a narrow screen where the panel is not shown (and anywhere outside the shell).
 */
export function usePanelVisible(): boolean {
  return useContext(PanelVisibleContext)
}
