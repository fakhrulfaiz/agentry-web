'use client'

import { createContext, createElement, useContext, type ReactNode } from 'react'
import { useMediaQuery } from '@astryxdesign/core/hooks'

/** What the server takes the screen for, from the browser's own header; only for the first picture, then the real width counts. */
const Guess = createContext(false)

export function PhoneGuess({ isPhone, children }: { isPhone: boolean; children: ReactNode }) {
  return createElement(Guess.Provider, { value: isPhone }, children)
}

/** The server's guess, for a component that takes its own default. */
export const usePhoneGuess = (): boolean => useContext(Guess)

/** A screen without the rail: a phone, or a window as narrow as one. Everything laid out for phones asks here. */
export function useIsPhone(): boolean {
  return useMediaQuery('(width < 768px)', useContext(Guess))
}
