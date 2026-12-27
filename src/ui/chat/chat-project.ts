'use client'

import { createContext, useContext } from 'react'

/** The project of the chat being shown, so a file it made can be added there; null outside a project. */
export const ChatProjectContext = createContext<{ sessionId: string; projectId: string } | null>(null)

export const useChatProject = () => useContext(ChatProjectContext)
